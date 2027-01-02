import type { Caught, Node } from "./match.ts";

/** One kind of code that people write by hand, and what stands for it. */
export interface Rule {
  /** The helper. */
  name: string;
  /** What it looks like: `$A` is anything, `$NAME` a name, `$PATH` a name or a field of it, `$TEXT` written words, `$REST` the other fields. */
  from: readonly string[];
  /** What takes its place. Left out, or nothing: a person has to look. */
  to?: string | ((caught: Caught, source: string) => string | undefined);
  /** It means exactly the same, so it may be written by itself. */
  exact?: boolean | ((caught: Caught) => boolean);
  /** Where the helper comes from. Left out: it belongs to something that is there. */
  door?: "sawhorse" | "sawhorse/helpers" | "sawhorse/react";
  /** Hardly shorter than what stands there, so it is for files that import from its door already. */
  isSmall?: boolean;
  /** What to know before one takes it. */
  says?: string;
}

const H = "sawhorse/helpers";
const fieldsOf = (caught: Caught): Node[] => caught["$REST"]!.node["properties"] as Node[];
const nameOf = (one: Node): string => String((one["key"] as Node | undefined)?.["name"]);

/** `list({ where: W, order: O })` as `first(W, { order: O })`. Nothing for what the short form doesn't take. */
const short = (what: string) => (caught: Caught, source: string) => {
  const fields = fieldsOf(caught);
  if (fields.some((one) => !["where", "order", "with", "names"].includes(nameOf(one))))
    return undefined;
  const textOf = ({ start, end }: Node) => source.slice(start, end);
  const where = fields.find((one) => nameOf(one) === "where")?.["value"] as Node | undefined;
  const more = fields.filter((one) => nameOf(one) !== "where").map(textOf);
  const given = [
    ...(where || more.length > 0 ? [where ? textOf(where) : "{}"] : []),
    ...(more.length > 0 ? [`{ ${more.join(", ")} }`] : []),
  ];
  return `${caught["$NAME"]!.text}.${what}(${given.join(", ")})`;
};
const awaited =
  (before: (caught: Caught) => string, after = "") =>
  (caught: Caught, source: string) => {
    const call = short("first")(caught, source);
    return call && `${before(caught)}await ${call}${after}`;
  };

/** With a value that may be missing, `list` passes over the condition and `first` refuses. Written words are always there. */
const isSure = (caught: Caught): boolean => {
  const where = fieldsOf(caught).find((one) => nameOf(one) === "where")?.["value"] as
    | Node
    | undefined;
  if (!where) return true;
  if (where.type !== "ObjectExpression") return false;
  const fields = where["properties"] as Node[];
  return fields.every((one) => (one["value"] as Node | undefined)?.type === "Literal");
};
/** `a?.b.filter(…)` is nothing at all when there is no `a`, and a helper would be given that nothing. */
function isMaybe(node: Node): boolean {
  const inner = (node["object"] ?? node["callee"]) as Node | undefined;
  return node["optional"] === true || (inner !== undefined && isMaybe(inner));
}
/** What walks by itself has a `filter` too, and gives no list. */
const isList = (caught: Caught): boolean => {
  const { node, text } = caught["$A"]!;
  return !/\.(values|entries|keys)\(\)$/.test(text) && !isMaybe(node);
};
const ONE = "$NAME.list({ limit: 1, $REST })";
const RECORD =
  "It is undefined until it is here, and null when there is none: look where you compare it with undefined.";
const FIRST =
  "first() refuses a condition without a value. list() passed over it, and gave any record.";

const refusals = (code: string, name: string): Rule[] => [
  {
    name,
    door: "sawhorse",
    exact: true,
    from: [`if (!$A) throw new SawhorseError("${code}", $TEXT);`],
    to: `${name}($A, $TEXT);`,
  },
  {
    name,
    door: "sawhorse",
    exact: true,
    from: [`if ($A === $B) throw new SawhorseError("${code}", $TEXT);`],
    to: `${name}($A !== $B, $TEXT);`,
  },
  {
    name,
    door: "sawhorse",
    exact: true,
    from: [`if ($A !== $B) throw new SawhorseError("${code}", $TEXT);`],
    to: `${name}($A === $B, $TEXT);`,
  },
  {
    name,
    door: "sawhorse",
    exact: true,
    from: [`if ($PATH) throw new SawhorseError("${code}", $TEXT);`],
    to: `${name}(!$PATH, $TEXT);`,
  },
];

export const rules: readonly Rule[] = [
  {
    name: "first",
    from: [`const [$NAMEX] = await ${ONE};`],
    to: awaited((caught) => `const ${caught["$NAMEX"]!.text} = `, ";"),
    exact: isSure,
    says: FIRST,
  },
  {
    name: "first",
    from: [`(await ${ONE})[0]`],
    to: awaited(() => ""),
    exact: isSure,
    says: FIRST,
  },
  { name: "all", from: ["$NAME.list({ limit: Infinity, $REST })"], to: short("all"), exact: true },
  {
    name: "useRecord",
    door: "sawhorse/react",
    from: ["useList($NAME, { where: $A, limit: 1 }).rows[0]"],
    to: "useRecord($NAME, $A)",
    says: RECORD,
  },
  {
    name: "useRecord",
    door: "sawhorse/react",
    from: ["useList($NAME, { limit: 1, $REST })"],
    says: RECORD,
  },
  {
    name: "ensureFound",
    door: "sawhorse",
    exact: true,
    from: [
      'const $NAMEX = await $NAME.first($A); if (!$NAMEX) throw new SawhorseError("not_found", $TEXT);',
    ],
    to: "const $NAMEX = ensureFound(await $NAME.first($A), $TEXT);",
  },
  ...refusals("conflict", "ensure"),
  ...refusals("forbidden", "ensureAllowed"),
  {
    name: "requireUser",
    door: "sawhorse",
    from: [
      'if (!$NAME || $NAME.startsWith("guest:")) throw new SawhorseError("unauthenticated", $TEXT);',
    ],
    says: "const who = requireUser();",
  },
  {
    name: "compact",
    door: H,
    from: ["$A.filter(Boolean)"],
    to: "compact($A)",
    exact: isList,
    isSmall: true,
  },
  {
    name: "unique",
    door: H,
    from: ["[...new Set($A)]", "Array.from(new Set($A))"],
    to: "unique($A)",
    exact: true,
    isSmall: true,
  },
  {
    name: "keyBy",
    door: H,
    from: ["Object.fromEntries($A.map(($NAME) => [$NAME.$NAMEKEY, $NAME]))"],
    to: 'keyBy($A, "$NAMEKEY")',
    exact: true,
  },
  {
    name: "sleep",
    door: H,
    from: ["new Promise(($NAME) => setTimeout($NAME, $A))"],
    to: "sleep($A)",
    exact: true,
  },
  {
    name: "today",
    door: H,
    from: [
      "new Date().toISOString().slice(0, 10)",
      "now().slice(0, 10)",
      'new Date().toISOString().split("T")[0]',
    ],
    to: 'today("UTC")',
    exact: true,
    says: "This is the date in UTC. today() is the one where the reader is.",
  },
  {
    name: "now",
    door: H,
    from: ["new Date().toISOString()"],
    to: "now()",
    exact: true,
    isSmall: true,
  },
  {
    name: "sumBy",
    door: H,
    from: ["$A.reduce(($NAMES, $NAME) => $NAMES + $NAME.$NAMEKEY, 0)"],
    to: 'sumBy($A, "$NAMEKEY")',
    says: "It takes away the dust of adding: 0.1 and 0.2 are 0.3.",
  },
  {
    name: "sortBy",
    door: H,
    from: [
      "$A.sort(($NAME, $NAMEB) => $NAME.$NAMEKEY - $NAMEB.$NAMEKEY)",
      "$A.toSorted(($NAME, $NAMEB) => $NAME.$NAMEKEY - $NAMEB.$NAMEKEY)",
      "$A.sort(($NAME, $NAMEB) => $NAME.$NAMEKEY.localeCompare($NAMEB.$NAMEKEY))",
      "$A.toSorted(($NAME, $NAMEB) => $NAME.$NAMEKEY.localeCompare($NAMEB.$NAMEKEY))",
    ],
    to: 'sortBy($A, "$NAMEKEY")',
    says: "It gives a new list, and orders words as the reader's language does.",
  },
  {
    name: "sortBy",
    door: H,
    from: [
      "$A.sort(($NAME, $NAMEB) => $NAMEB.$NAMEKEY - $NAME.$NAMEKEY)",
      "$A.toSorted(($NAME, $NAMEB) => $NAMEB.$NAMEKEY - $NAME.$NAMEKEY)",
      "$A.sort(($NAME, $NAMEB) => $NAMEB.$NAMEKEY.localeCompare($NAME.$NAMEKEY))",
      "$A.toSorted(($NAME, $NAMEB) => $NAMEB.$NAMEKEY.localeCompare($NAME.$NAMEKEY))",
    ],
    to: 'sortBy($A, "-$NAMEKEY")',
    says: "It gives a new list, and orders words as the reader's language does.",
  },
  {
    name: "round",
    door: H,
    from: ["Math.round($A * 100) / 100"],
    to: "round($A, 2)",
    says: "1.005 becomes 1.01, as on an invoice.",
  },
  {
    name: "clamp",
    door: H,
    from: [
      "Math.min(Math.max($A, $B), $C)",
      "Math.max($B, Math.min($A, $C))",
      "Math.min($C, Math.max($B, $A))",
    ],
    to: "clamp($A, $B, $C)",
    says: "Look which of them is the lowest and which the highest.",
  },
  {
    name: "addDays",
    door: H,
    from: ["864e5", "24 * 60 * 60 * 1000", "24 * 3600 * 1000", "1000 * 60 * 60 * 24"],
    says: "addDays(date, 3), daysBetween(from, to).",
  },
  {
    name: "pluralize",
    door: H,
    from: [
      "$A === 1 ? $WORDS : $WORDSB",
      "$A !== 1 ? $WORDS : $WORDSB",
      "$A > 1 ? $WORDS : $WORDSB",
    ],
    says: 'pluralize(many, "{0} seat", "{0} seats") is right in every language.',
  },
  {
    name: "formatMoney",
    door: H,
    from: ['new Intl.NumberFormat($A, { style: "currency", $REST })'],
    says: 'formatMoney(12.5, "EUR").',
  },
  {
    name: "formatNumber",
    door: H,
    from: ["$A.toLocaleString($B)", "new Intl.NumberFormat($A)", "new Intl.NumberFormat($A, $B)"],
    says: "formatNumber(1234.5), and formatDate or formatTime for a date.",
  },
  {
    name: "formatDate",
    door: H,
    from: [
      "$A.toLocaleDateString($B, $C)",
      "$A.toLocaleDateString($B)",
      "$A.toLocaleTimeString($B, $C)",
      "new Intl.DateTimeFormat($A, $B)",
    ],
    says: "formatDate, formatTime, formatDateTime, formatDateRange or timeAgo know the reader's language and zone.",
  },
  {
    name: "capitalize",
    door: H,
    from: [
      "$A[0].toUpperCase() + $A.slice(1)",
      "$A[0]!.toUpperCase() + $A.slice(1)",
      "$A.charAt(0).toUpperCase() + $A.slice(1)",
    ],
    to: "capitalize($A)",
    says: "As the reader's language writes it, and an empty text stays empty.",
  },
  {
    name: "removeAccents",
    door: H,
    from: ['$A.normalize("NFD").replace($B, "")'],
    says: "Or slugify, for an address.",
  },
  {
    name: "isEqual",
    door: H,
    from: ["JSON.stringify($A) === JSON.stringify($B)"],
    to: "isEqual($A, $B)",
    says: "It doesn't mind the order of the fields.",
  },
  {
    name: "stripHtml",
    door: H,
    from: ["$A.replace(/<[^>]*>/g, $B)", "$A.replace(/<[^>]+>/g, $B)"],
    says: "It also leaves out scripts and styles, and reads &amp; as &.",
  },
  {
    name: "searchList",
    door: H,
    from: ["$L.filter(($X) => $A.toLowerCase().includes($B.toLowerCase()))"],
    says: 'searchList(people, text, ["name", "town"]) finds "rene" in "René", and the words in any order.',
  },
  {
    name: "useCopy",
    door: "sawhorse/react",
    from: ["navigator.clipboard.writeText($A)"],
    says: "const { copied, copy } = useCopy();",
  },
  {
    name: "useLocalStorage",
    door: "sawhorse/react",
    from: ["localStorage.getItem($A)"],
    says: 'const [side, setSide] = useLocalStorage("side", "left");',
  },
  {
    name: "useSessionStorage",
    door: "sawhorse/react",
    from: ["sessionStorage.getItem($A)"],
    says: 'const [answer, setAnswer] = useSessionStorage("answer", "");',
  },
  {
    name: "useVisible",
    door: "sawhorse/react",
    from: ["new IntersectionObserver($A)", "new IntersectionObserver($A, $B)"],
    says: "const [ref, isVisible] = useVisible(); for the end of a list there is useInfiniteScroll.",
  },
  {
    name: "useSize",
    door: "sawhorse/react",
    from: ["new ResizeObserver($A)"],
    says: "const [ref, { width }] = useSize();",
  },
  {
    name: "useMediaQuery",
    door: "sawhorse/react",
    from: ["matchMedia($A).matches", "window.matchMedia($A).matches"],
    says: "It hears when that changes, and the server can draw the page.",
  },
  {
    name: "useLeaveWarning",
    door: "sawhorse/react",
    from: ['addEventListener("beforeunload", $A)', 'window.addEventListener("beforeunload", $A)'],
    says: "It asks for links too, which change the page without a load.",
  },
  {
    name: "shareLink",
    door: "sawhorse/react",
    from: ["navigator.share($A)"],
    says: "Where a device has nothing to share with, it copies the address.",
  },
];

/** Names people give to helpers of their own, and what we call them. */
export const alike: Readonly<Record<string, string>> = {
  levenshtein: "similarity",
  didYouMean: "bestMatch",
  closest: "bestMatch",
  stripTags: "stripHtml",
  htmlToText: "stripHtml",
  autolink: "linkify",
  contrast: "contrastRatio",
  textOn: "readableTextColor",
  inkOn: "readableTextColor",
  blend: "mixColors",
  avatarColor: "colorFor",
  shrinkImage: "resizeImage",
  useInView: "useVisible",
  useElementSize: "useSize",
  useStepper: "useSteps",
  useUndoRedo: "useUndo",
  useUnsavedChanges: "useLeaveWarning",
  useAutoSave: "useAutosave",
  useMedia: "useMediaQuery",
  download: "downloadFile",
  saveFile: "downloadFile",
  uniq: "unique",
  uniqBy: "uniqueBy",
  slug: "slugify",
  toSlug: "slugify",
  plural: "pluralize",
  howMany: "pluralize",
  delay: "sleep",
  wait: "sleep",
  money: "formatMoney",
  euro: "formatMoney",
  euros: "formatMoney",
  formatCurrency: "formatMoney",
  ago: "timeAgo",
  relativeTime: "timeAgo",
  shorten: "truncate",
  ellipsis: "truncate",
  plusDays: "addDays",
  daysLater: "addDays",
  inDays: "addDays",
  diffDays: "daysBetween",
  groupCount: "countBy",
  indexBy: "keyBy",
  nowIso: "now",
  todayIso: "today",
  orderBy: "sortBy",
  countTokens: "estimateTokens",
  tokensOf: "estimateTokens",
  splitText: "chunkText",
  toTable: "toMarkdownTable",
  maskSecrets: "redact",
  anonymize: "redact",
  timed: "measure",
  mean: "average",
  avg: "average",
  addVat: "addTax",
  removeVat: "removeTax",
  convertCurrency: "convertMoney",
  inCents: "toCents",
  addBusinessDays: "addWorkingDays",
  isBusinessDay: "isWorkingDay",
  isWorkday: "isWorkingDay",
  isoWeek: "weekNumber",
  weekOfYear: "weekNumber",
  monthWeeks: "monthGrid",
  isOverlapping: "overlaps",
  mergeIntervals: "mergeRanges",
  parseRule: "parseRRule",
  readRule: "parseRRule",
  writeRule: "formatRRule",
  isEmailAddress: "isEmail",
  validateEmail: "isEmail",
  isValidEmail: "isEmail",
  isValidIban: "isIban",
  isIBAN: "isIban",
  isValidPhone: "isPhone",
  toE164: "normalizePhone",
  isValidUrl: "isUrl",
  isURL: "isUrl",
  isVAT: "isVatNumber",
  useDebounced: "useDebounce",
  useMediaQuery: "useIsMobile",
};
