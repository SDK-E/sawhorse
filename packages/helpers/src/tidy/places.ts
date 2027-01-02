import {
  find,
  patternOf,
  walk,
  type Caught,
  type Code,
  type Match,
  type Node,
  type Read,
} from "./match.ts";
import { alike, rules, type Rule } from "./rules.ts";

/** One piece of code that a helper would do. */
export interface Place {
  /** The helper. */
  name: string;
  line: number;
  code: string;
  /** What would stand there. Nothing when a person has to write it. */
  instead?: string | undefined;
  says?: string | undefined;
  /** It means the same, so `--write` may do it. */
  exact: boolean;
}
/** One that may be written. */
export interface Change {
  start: number;
  end: number;
  text: string;
  name: string;
  door?: Rule["door"];
}

const lineAt = (text: string, at: number): number => text.slice(0, at).split("\n").length;
const short = (text: string): string => text.replace(/\s+/g, " ");

function insteadOf({ to }: Rule, { caught, around }: Match, source: string): string | undefined {
  const text =
    typeof to === "function"
      ? to(caught, source)
      : to?.replace(/\$[A-Z]+/g, (name) => caught[name]?.text ?? name);
  const isHeld = around && ["MemberExpression", "TSNonNullExpression"].includes(around.type);
  return text?.startsWith("await ") && isHeld ? `(${text})` : text;
}

/** A comment between what moves would be lost. */
const hasComment = ({ comments }: Code, { start, end, caught }: Match): boolean => {
  const kept = Object.values(caught as Caught).map(({ node }) => node);
  return comments.some(
    (one) =>
      one.start >= start &&
      one.end <= end &&
      !kept.some((node) => one.start >= node.start && one.end <= node.end),
  );
};

/** What stands behind a dot or in front of a colon is no name of the file's own. */
const isPart = (node: Node, around?: Node): boolean =>
  (around?.type === "MemberExpression" && around["property"] === node && !around["computed"]) ||
  (around?.type === "Property" && around["key"] === node && !around["shorthand"]);

/** The names a file uses, and the functions it makes at its top. */
function namesIn(code: Code) {
  const used = new Set<string>();
  const own = new Map<string, Node>();
  for (const top of code.body) {
    const declared = (top["declaration"] as Node | null | undefined) ?? top;
    const made = (declared["declarations"] as Node[] | undefined) ?? [declared];
    for (const one of made) {
      const name = (one["id"] as Node | null | undefined)?.["name"];
      const what = one["init"] as Node | null | undefined;
      const isMade = one.type === "FunctionDeclaration" || what?.type === "ArrowFunctionExpression";
      if (isMade && typeof name === "string") own.set(name, one);
    }
    if (top.type === "ImportDeclaration") continue;
    walk(top, (node, around) => {
      if (node.type === "Identifier" && !isPart(node, around)) used.add(String(node["name"]));
    });
  }
  return { used, own };
}

/** What the file imports, by the name it has there: `{ now: "sawhorse/helpers" }`. */
function importsOf(code: Code): Record<string, string> {
  const all = code.body.filter((one) => one.type === "ImportDeclaration");
  return Object.fromEntries(
    all.flatMap((one) =>
      (one["specifiers"] as Node[]).map((it) => [
        String((it["local"] as Node)["name"]),
        String((one["source"] as Node)["value"]),
      ]),
    ),
  );
}

/** What a file says about itself, for all rules. */
function about(code: Code) {
  const { used, own } = namesIn(code);
  const imported = importsOf(code);
  /** Whether the helper can have its name here. */
  const isFree = ({ name, door }: Rule) =>
    !door || (imported[name] ? imported[name] === door : !used.has(name) && !own.has(name));
  const doors = new Set(Object.values(imported));
  /** A small helper isn't worth a line that imports it. */
  const isWorth = ({ isSmall, door }: Rule) => !isSmall || !door || doors.has(door);
  return { own, isFree, isWorth };
}

/** What a rule says about one place. Nothing where its answer doesn't fit. */
function placeOf(code: Code, rule: Rule, match: Match, isFree: boolean) {
  const { start, end, caught } = match;
  const instead = insteadOf(rule, match, code.text);
  if (rule.to && instead === undefined) return undefined;
  const { name, says, door, exact = false } = rule;
  const isSame = typeof exact === "function" ? exact(caught) : exact;
  const canWrite = instead !== undefined && isFree && !hasComment(code, match);
  const line = lineAt(code.text, start);
  const place: Place = {
    name,
    line,
    code: short(code.text.slice(start, end)),
    instead,
    says,
    exact: canWrite && isSame,
  };
  return {
    start,
    end,
    place,
    change: canWrite ? { start, end, text: instead, name, door } : undefined,
  };
}

export interface Found {
  places: Place[];
  changes: Change[];
}
/** All that helpers would do in a file, and the changes that mean the same. `only`: those of one helper, and then also the ones that somebody has looked at. */
export type Look = (file: string, text: string, only?: string) => Found;

/** The names a pattern can't do without. Most files have none of them, and are done at once. */
const wordsOf = (pattern: string): string[] =>
  (pattern.match(/\$?[A-Za-z]{3,}/g) ?? []).filter((word) => !word.startsWith("$"));

/** `helpers`: the names of all there are, to find functions that are called the same. */
export function createLook(read: Read, helpers: readonly string[]): Look {
  const patterns = rules.map((rule) => {
    const all = rule.from.map((from) => ({ pattern: patternOf(read, from), words: wordsOf(from) }));
    return [rule, all] as const;
  });
  return (file, text, only) => {
    const code = read(file, text);
    if (!code) return { places: [], changes: [] };
    const { own, isFree, isWorth } = about(code);
    const asked = patterns.filter(([rule]) => (only ? rule.name === only : isWorth(rule)));
    const spans: Span[] = [];
    const found = asked.reduce<Found>(
      (before, [rule, all]) => {
        const isOpen = isFree(rule);
        const likely = all.filter(({ words }) => words.every((word) => text.includes(word)));
        for (const match of likely.flatMap(({ pattern }) => find(code, pattern)))
          add(before, spans, placeOf(code, rule, match, isOpen), only !== undefined);
        return before;
      },
      { places: [], changes: [] },
    );
    const alikes = ownAlike(own, helpers, text).filter(({ name }) => !only || name === only);
    return { ...found, places: [...found.places, ...alikes] };
  };
}

type Span = Pick<Change, "start" | "end" | "name">;
/** One inside another that is already written comes in the next round, and one of the same kind is the same. */
function add(
  { places, changes }: Found,
  spans: Span[],
  one: ReturnType<typeof placeOf>,
  isAsked: boolean,
): void {
  if (!one) return;
  const { start, end, place, change } = one;
  const meets = (it: Span) => start < it.end && end > it.start;
  if (changes.some(meets) || spans.some((it) => it.name === place.name && meets(it))) return;
  spans.push({ start, end, name: place.name });
  places.push(place);
  if (change && (place.exact || isAsked)) changes.push(change);
}

/** Functions of the project that are called as a helper is, or nearly. */
const ownAlike = (
  own: ReadonlyMap<string, Node>,
  helpers: readonly string[],
  text: string,
): Place[] =>
  [...own].flatMap(([code, { start }]) => {
    const name = helpers.includes(code) ? code : Object.hasOwn(alike, code) && alike[code];
    const says = `A function of your own. ${name} may do the same.`;
    return name ? [{ name, line: lineAt(text, start), code, says, exact: false }] : [];
  });

/** The file with its changes, and with what it has to import for them. */
export function written(text: string, changes: readonly Change[]): string {
  let now = text;
  for (const { start, end, text: instead } of changes.toSorted((a, b) => b.start - a.start))
    now = now.slice(0, start) + instead + now.slice(end);
  const doors = Map.groupBy(changes, ({ door }) => door);
  for (const [door, all] of doors)
    if (door) now = withImport(now, door, [...new Set(all.map(({ name }) => name))]);
  return withoutUnused(
    withoutUnused(now, "SawhorseError", "sawhorse"),
    "useList",
    "sawhorse/react",
  );
}

/** What the changes made superfluous is no longer imported. */
function withoutUnused(text: string, name: string, door: string): string {
  if (text.match(new RegExp(`\\b${name}\\b`, "g"))?.length !== 1) return text;
  return text.replace(importFrom(door), (_, all: string) => {
    const kept = namesOf(all).filter((one) => one !== name);
    return kept.length > 0 ? `${importOf(kept, door)}\n` : "";
  });
}

const importFrom = (door: string) => new RegExp(`import \\{([^}]*)\\} from "${door}";\\n`);
const importOf = (names: readonly string[], door: string): string =>
  `import { ${names.join(", ")} } from "${door}";`;
const namesOf = (text = ""): string[] =>
  text
    .split(",")
    .map((one) => one.trim())
    .filter(Boolean);

function withImport(text: string, door: string, names: readonly string[]): string {
  const there = importFrom(door).exec(text);
  const line = `${importOf([...new Set([...namesOf(there?.[1]), ...names])], door)}\n`;
  if (there) return text.replace(there[0], line);
  const first = /^import [^;]*;\n/m.exec(text);
  const at = first ? first.index : 0;
  return text.slice(0, at) + line + text.slice(at);
}
