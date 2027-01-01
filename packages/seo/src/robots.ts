/** What robots are asked not to read. They read a beginning, so `/write` alone would also hide `/writers`. */
export function robots(
  { hide = [], block = [] }: { hide?: readonly string[]; block?: readonly string[] },
  languages: readonly string[],
  url: string,
): string {
  const leads = languages.length > 1 ? ["", ...languages.map((one) => `/${one}`)] : [""];
  const closed = hide.flatMap((path) =>
    path === "/"
      ? ["/"]
      : leads.flatMap((lead) => ["$", "/", "?"].map((end) => `${lead}${path}${end}`)),
  );
  const rules = closed.length > 0 ? closed.map((path) => `Disallow: ${path}`) : ["Disallow:"];
  const shut =
    block.length > 0 ? [...block.map((one) => `User-agent: ${one}`), "Disallow: /", ""] : [];
  const map = hide.includes("/") ? [] : ["", `Sitemap: ${new URL("/sitemap.xml", url).href}`];
  return [...shut, "User-agent: *", ...rules, ...map, ""].join("\n");
}
