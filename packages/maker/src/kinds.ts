/**
 * The kinds of project people build, by family. A name enters a door when two kinds of different
 * families need it: that is what makes it part of a framework and not of one product.
 */
const families: Record<string, readonly string[]> = {
  talk: ["chatbot", "support desk", "community", "messenger"],
  sell: ["online shop", "subscription software", "marketplace", "invoicing"],
  time: ["booking site", "event", "calendar", "delivery"],
  one: ["habit tracker", "household", "phone app", "notebook"],
  read: ["website", "blog", "learning platform", "newsletter"],
  work: ["internal tool", "customer list", "report", "project board"],
  play: ["game back end", "quiz", "live event"],
  machine: ["team of agents", "automation", "public api", "data pipeline", "sensors"],
};

const familyOf = new Map(
  Object.entries(families).flatMap(([family, kinds]) => kinds.map((kind) => [kind, family])),
);

/** What is wrong with "online shop, habit tracker", or nothing. */
export function wrongKinds(list: string): string | undefined {
  const kinds = list.split(",").map((kind) => kind.trim().toLowerCase());
  const unknown = kinds.filter((kind) => !familyOf.has(kind));
  if (unknown.length > 0)
    return `${unknown.join(", ")} is no kind of project. Known: ${[...familyOf.keys()].join(", ")}.`;
  return new Set(kinds.map((kind) => familyOf.get(kind))).size < 2
    ? "name two kinds of project that have nothing to do with each other."
    : undefined;
}
