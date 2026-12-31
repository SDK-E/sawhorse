/** `/orders/:id` and `/orders/7` give `{ id: "7" }`. */
export function match(path: string, address: string): Record<string, string> | undefined {
  const parts = path.split("/").filter(Boolean);
  const given = address.split("/").filter(Boolean);
  if (parts.length !== given.length) return undefined;
  const params: Record<string, string> = {};
  for (const [i, part] of parts.entries()) {
    const value = given[i] ?? "";
    if (part.startsWith(":")) params[part.slice(1)] = decodeURIComponent(value);
    else if (part !== value) return undefined;
  }
  return params;
}
