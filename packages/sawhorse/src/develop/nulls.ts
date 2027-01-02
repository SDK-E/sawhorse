import { parseSync } from "vite";

export const lineAt = (text: string, at: number): number => text.slice(0, at).split("\n").length;

/** Where a page may still take the null of `useAsk` for something else. */
export interface NullPlace {
  file: string;
  line: number;
  says: string;
}
type Node = { type: string; start: number; end: number } & Record<string, any>;

const ASKS = "useAsk";
const COMPARED = new Set(["===", "!=="]);
const isNode = (value: unknown): value is Node => typeof (value as Node | null)?.type === "string";
const isFunction = (node: Node | undefined) =>
  /^(Arrow)?Function(Expression|Declaration)?/.test(node?.type ?? "");

/** Every node, with those around it. The closest one comes last. */
function walk(node: Node, visit: (node: Node, above: readonly Node[]) => void, above: Node[] = []) {
  visit(node, above);
  const inside = [...above, node];
  for (const value of Object.values(node))
    for (const one of Array.isArray(value) ? value : [value])
      if (isNode(one)) walk(one, visit, inside);
}
/** Without what only the types say. */
const bare = (node: Node | undefined): Node | undefined =>
  node && /^(TS(As|NonNull|Satisfies)|Parenthesized)Expression$/.test(node.type)
    ? bare(node.expression)
    : node;
const isUndefined = (node: Node) => node.type === "Identifier" && node.name === "undefined";
const nameOf = (node: Node | undefined): string | undefined => node?.id?.name ?? node?.name;

/** What a part or a function takes that has a value of its own when it is left out, or is compared with undefined. */
type Takes = Map<string, Set<string>>;

class Look {
  /** What gives what `useAsk` gave. */
  readonly askers = new Set([ASKS]);
  readonly takes: Takes = new Map();
  readonly files: { file: string; text: string; program: Node }[] = [];

  constructor(texts: ReadonlyMap<string, string>) {
    for (const [file, text] of texts) {
      const { program, errors } = parseSync(file, text, { preserveParens: false });
      if (errors.length === 0) this.files.push({ file, text, program: program as unknown as Node });
    }
    for (const { program } of this.files) this.#learnTakes(program);
    for (let had = 0; had < this.askers.size;) {
      had = this.askers.size;
      for (const { program } of this.files) this.#learnAskers(program);
    }
  }

  isAsk = (node: Node | undefined): boolean => {
    const it = bare(node);
    return it?.type === "CallExpression" && this.askers.has(it.callee.name);
  };

  /** A function by its name: declared, or as a constant. */
  #named(node: Node): [string, Node] | undefined {
    const made = node.type === "VariableDeclarator" ? bare(node.init) : node;
    const name = nameOf(node);
    return name && isFunction(made) ? [name, made!] : undefined;
  }

  #learnAskers(program: Node): void {
    walk(program, (node) => {
      const [name, made] = this.#named(node) ?? [];
      if (!name || !made) return;
      const given = new Set<string>();
      walk(made.body, (one, above) => {
        if (above.some(isFunction)) return;
        if (one.type === "VariableDeclarator" && this.isAsk(one.init)) given.add(nameOf(one)!);
        const back = one.type === "ReturnStatement" ? bare(one.argument) : undefined;
        if (this.isAsk(back) || given.has(back?.name)) this.askers.add(name);
      });
      if (this.isAsk(made.body)) this.askers.add(name);
    });
  }

  #learnTakes(program: Node): void {
    walk(program, (node) => {
      const [name, made] = this.#named(node) ?? [];
      if (!name || !made) return;
      const found = takesOf(made);
      if (found.size > 0)
        this.takes.set(name, new Set([...(this.takes.get(name) ?? []), ...found]));
    });
  }
}

/** The places and names of what it takes that have an answer for undefined: a default, or a comparison. */
function takesOf({ params, body }: Node): Set<string> {
  const found = new Set<string>();
  const look = (name: string, taken: Node) => {
    if (taken.type === "AssignmentPattern" || isCompared(body, taken.name)) found.add(name);
  };
  for (const [at, param] of (params as Node[]).entries()) {
    look(`${at}`, param);
    const taken = param.type === "AssignmentPattern" ? param.left : param;
    if (taken.type !== "ObjectPattern") continue;
    for (const { key, value } of taken.properties) if (value) look(key.name, value);
  }
  return found;
}

/** `name === undefined`, `typeof name === "undefined"` and their opposites. */
const comparesWith = (node: Node, name: string | undefined): boolean => {
  if (node.type !== "BinaryExpression" || !COMPARED.has(node.operator) || !name) return false;
  const [one, other] = [bare(node.left)!, bare(node.right)!];
  const isIt = (it: Node) =>
    it.name === name || (it.type === "UnaryExpression" && it.argument.name === name);
  return (
    (isIt(one) && (isUndefined(other) || other.value === "undefined")) ||
    (isIt(other) && isUndefined(one))
  );
};
function isCompared(body: Node, name: string | undefined): boolean {
  let found = false;
  walk(body, (node) => (found ||= comparesWith(node, name)));
  return found;
}

/** The places in these files, by their names. */
export function nullPlaces(texts: ReadonlyMap<string, string>): NullPlace[] {
  const look = new Look(texts);
  return look.files.flatMap(({ file, text, program }) => {
    const found = new Map<number, string>();
    const say = ({ start }: Node, says: string) => found.set(start, says);
    walk(program, (node, above) => {
      if (node.type === "VariableDeclarator" && look.isAsk(node.init)) {
        if (node.id.type !== "Identifier") return say(node, "takes it apart, which null refuses");
        follow(look, above.findLast(isFunction) ?? program, node.id.name, say);
      }
      if (look.isAsk(node)) handedOn(look, node, above, say);
      if (
        node.type === "TSAsExpression" &&
        look.isAsk(node) &&
        !/\bnull\b/.test(typeIn(text, node))
      )
        say(node, '"as" hides from the types that it may be null');
    });
    return [...found].map(([start, says]) => ({ file, line: lineAt(text, start), says }));
  });
}

const typeIn = (text: string, { typeAnnotation: type }: Node): string =>
  text.slice(type.start, type.end);

type Say = (node: Node, says: string) => void;
/** What becomes of a value inside the function that asked for it. */
function follow(look: Look, inside: Node, name: string, say: Say): void {
  walk(inside, (node, above) => {
    if (comparesWith(node, name)) say(node, `"${name}" may be null here too`);
    if (node.type === "Identifier" && node.name === name) handedOn(look, node, above, say);
  });
}

/** Given to a part or a function that only knows undefined. */
function handedOn(look: Look, node: Node, above: readonly Node[], say: Say): void {
  const to = above.findLast((one) => one !== node && bare(one) === one);
  const [called, place] =
    to?.type === "CallExpression" ? inCall(to, node) : inPart(to, above.slice(-3));
  if (!called || !look.takes.get(called)?.has(place!)) return;
  const shown = to!.type === "CallExpression" ? `${called}(…)` : `<${called} ${place}>`;
  say(node, `${shown} has an answer for undefined, and not for null`);
}
const inCall = (to: Node, node: Node): string[] => [
  to["callee"].name,
  `${(to["arguments"] as Node[]).findIndex((one) => bare(one) === node)}`,
];
const inPart = (to: Node | undefined, [element, attribute]: readonly Node[]): string[] =>
  to?.type === "JSXExpressionContainer" && attribute?.type === "JSXAttribute"
    ? [element!["name"]?.name, attribute["name"].name]
    : [];
