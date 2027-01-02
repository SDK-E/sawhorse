/** A piece of code as the parser gives it. */
export interface Node {
  type: string;
  start: number;
  end: number;
  [key: string]: unknown;
}
/** What stood where a pattern has a name with a dollar: its node, and its words. */
export type Caught = Record<string, { node: Node; text: string }>;
export interface Match {
  start: number;
  end: number;
  caught: Caught;
  /** What it stands in. */
  around: Node | undefined;
}

export interface Code {
  text: string;
  body: Node[];
  comments: readonly { start: number; end: number }[];
}
/** Reads a file, or gives nothing for one with a mistake in it. Whoever calls us brings the parser: it is large, and a build has one. */
export type Read = (file: string, text: string) => Code | undefined;

/** A pattern is code of its own: one expression, or statements that follow each other. */
export function patternOf(read: Read, text: string): Node[] {
  const code = read("pattern.ts", text);
  if (!code) throw new Error(`This pattern is no code: ${text}`);
  const [first] = code.body;
  return code.body.length === 1 && first?.type === "ExpressionStatement" && !text.endsWith(";")
    ? [first["expression"] as Node]
    : code.body;
}

const isNode = (value: unknown): value is Node =>
  typeof value === "object" && value !== null && typeof (value as Node).type === "string";

/** Goes through all nodes, the outer ones first. False from `see`: not into this one. */
export function walk(
  node: Node,
  see: (node: Node, around?: Node) => boolean | void,
  around?: Node,
): void {
  if (see(node, around) === false) return;
  for (const value of Object.values(node))
    for (const one of Array.isArray(value) ? value : [value]) if (isNode(one)) walk(one, see, node);
}

/** All places of a file that look like the pattern, none inside another. */
export function find(code: Code, pattern: readonly Node[]): Match[] {
  const found: Match[] = [];
  const many = pattern.length;
  const tryAt = (nodes: readonly Node[], around?: Node): boolean => {
    const caught: Caught = {};
    if (!pattern.every((one, i) => isLike(one, nodes[i], caught, code.text))) return false;
    found.push({ start: nodes[0]!.start, end: nodes[many - 1]!.end, caught, around });
    return true;
  };
  const inList = (list: readonly Node[], around?: Node) =>
    list.some((_, at) => at + many <= list.length && tryAt(list.slice(at, at + many), around));
  const isWhole = many > 1;
  if (isWhole) inList(code.body);
  for (const top of code.body)
    walk(top, (node, around) => {
      if (!isWhole) return tryAt([node], around) ? false : undefined;
      const { body } = node;
      return Array.isArray(body) && inList(body as Node[], node) ? false : undefined;
    });
  return found;
}

/** What says nothing about what the code does. */
const ASIDE = new Set([
  "start",
  "end",
  "range",
  "loc",
  "raw",
  "regex",
  "decorators",
  "typeAnnotation",
]);
const TEXT = /^("|'|`[^$]*`$)/;

/** What ends up as words: written out, with something in it, or translated. */
const WORDS = new Set(["", "TemplateLiteral", "TaggedTemplateExpression"]);

/** `$WORDS` stands for words of any kind, `$A` for anything, `$NAME…` for a name, `$PATH` for a name or a field of it, `$TEXT` for words that are written out. */
function catches(name: string, node: Node, caught: Caught, source: string): boolean {
  const text = source.slice(node.start, node.end);
  if (name.startsWith("$NAME") && node.type !== "Identifier") return false;
  if (name === "$PATH" && !/^[\w$.]+$/.test(text)) return false;
  if (name.startsWith("$WORDS") && !WORDS.has(typeof node["value"] === "string" ? "" : node.type))
    return false;
  if (name.startsWith("$TEXT") && !TEXT.test(text)) return false;
  const before = caught[name];
  caught[name] ??= { node, text };
  return before === undefined || before.text === text;
}

const isLikeAll = (pattern: unknown[], given: unknown, caught: Caught, source: string): boolean =>
  Array.isArray(given) &&
  pattern.length === given.length &&
  pattern.every((one, i) => isLike(one, given[i], caught, source));

function isLike(pattern: unknown, given: unknown, caught: Caught, source: string): boolean {
  if (Array.isArray(pattern)) return isLikeAll(pattern, given, caught, source);
  if (pattern instanceof RegExp) return String(pattern) === String(given);
  if (!isNode(pattern)) return pattern === given || (pattern == null && given == null);
  if (!isNode(given)) return false;
  const name = pattern.type === "Identifier" && String(pattern["name"]);
  if (name && name.startsWith("$")) return catches(name, given, caught, source);
  const inner = bare(given);
  if (pattern.type !== inner.type) return false;
  if (pattern.type === "ObjectExpression") return isObject(pattern, inner, caught, source);
  return Object.keys(pattern).every(
    (key) => ASIDE.has(key) || isLike(pattern[key], inner[key], caught, source),
  );
}

/** `{ throw … }` with nothing else in it is the same as without its braces. */
const bare = (node: Node): Node => {
  const body = node["body"] as Node[];
  return node.type === "BlockStatement" && body.length === 1 && body[0]!.type === "ThrowStatement"
    ? body[0]!
    : node;
};

const keyOf = (one: Node): unknown => (one["key"] as Node | undefined)?.["name"];
/** In any order. `$REST` takes what the pattern doesn't name, and without it there may be nothing more. */
function isObject(pattern: Node, given: Node, caught: Caught, source: string): boolean {
  const asked = pattern["properties"] as Node[];
  const there = given["properties"] as Node[];
  const named = asked.filter((one) => keyOf(one) !== "$REST");
  const rest = there.filter((one) => !named.some((name) => keyOf(name) === keyOf(one)));
  if (named.length < asked.length)
    caught["$REST"] = { node: { ...given, properties: rest }, text: "" };
  else if (rest.length > 0) return false;
  return named.every((one) => {
    const same = there.find((two) => keyOf(two) === keyOf(one));
    return same !== undefined && isLike(one["value"], same["value"], caught, source);
  });
}
