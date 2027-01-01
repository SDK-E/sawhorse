/** Names that say nothing of anybody: `/orders/:id` instead of `/orders/4711`. What nobody knows is `other`. */
export function routeOf(
  path: string,
  pages: readonly string[],
  languages: readonly string[],
): string {
  const parts = path.split("/").slice(1);
  const plain = languages.includes(parts[0] ?? "") ? parts.slice(1) : parts;
  const page = pages.find((one) => fits(one.split("/").slice(1), plain));
  if (page) return page;
  const [first, kind, name] = parts;
  if (first !== "api" || !kind) return "other";
  return NAMED.has(kind) && name ? `/api/${kind}/${name}` : `/api/${kind}`;
}
/** Here a name of the project's own follows, and not that of a record. */
const NAMED = new Set(["actions", "agents", "models", "webhooks", "tools"]);

const fits = (page: readonly string[], parts: readonly string[]): boolean =>
  page.length === Math.max(parts.length, 1) &&
  page.every((one, at) => one.startsWith(":") || one === (parts[at] ?? ""));
