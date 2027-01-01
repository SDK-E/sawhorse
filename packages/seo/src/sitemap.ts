import { SawhorseError, type Model } from "sawhorse";
import { addressOf, asStranger, type Host, type Row } from "./records.ts";

/** Records of a model that have a page each. */
export interface Filled {
  path: string;
  model: Model;
  where: object | undefined;
}
/** Some lines of the map: one page, or the pages of some records. */
interface Piece {
  path: string;
  languages: readonly string[];
  of?: Filled & { skip: number };
}
interface Line {
  address: string;
  changed?: Date | undefined;
}

/** No file may have more lines than this, says sitemaps.org. */
const MOST = 50_000;
const SAFE: Readonly<Record<string, string>> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
};
const safe = (text: string): string => text.replace(/[&<>"]/g, (one) => SAFE[one]!);
const xml = (root: string, name: string, lines: readonly Line[]): string =>
  `<?xml version="1.0" encoding="UTF-8"?>
<${root} xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${lines.map(({ address, changed }) => `<${name}><loc>${safe(address)}</loc>${changed ? `<lastmod>${changed.toISOString()}</lastmod>` : ""}</${name}>`).join("\n")}
</${root}>
`;

/** What is to be found of a project. */
export interface Site {
  here: Host;
  filled: readonly Filled[];
  isHidden: (path: string) => boolean;
}

/** All there is: the pages without a placeholder, and the records in pieces small enough for a file each. */
async function piecesOf({ here, filled, isHidden }: Site, most: number) {
  const pages = here.pages().filter(({ path }) => !isHidden(path));
  const languagesOf = (path: string) => pages.find((one) => one.path === path)?.languages ?? [];
  // A page in two languages stands there three times: with each, and without one.
  const times = Math.max(1, ...pages.map(({ languages }) => languages.length + 1));
  const size = Math.floor(most / times);
  const fixed: Piece[] = pages.filter(({ path }) => !path.includes(":"));
  const records: Piece[] = [];
  let all = fixed.length;
  for (const one of filled.filter(({ path }) => !isHidden(path))) {
    const count = await asStranger(here, () => one.model.count(one.where));
    all += count;
    for (let skip = 0; skip < count; skip += size)
      records.push({ path: one.path, languages: languagesOf(one.path), of: { ...one, skip } });
  }
  const files = all > size ? [fixed, ...records.map((one) => [one])] : [[...fixed, ...records]];
  return { files: files.filter((file) => file.length > 0), size };
}

/** When each was last changed: the framework has written it down. What is too long ago stays away, as a wrong day is worse than none. */
async function changesOf({ machine }: Host, model: string, ids: string[]) {
  const rows = await machine.rows<{ record: string; at: Date }>(
    `select distinct on (e.record) e.record, c.at from sawhorse.change e join sawhorse.call c on c.id = e.call
      where e.model = $1 and e.record = any($2) order by e.record, e.id desc`,
    [model, ids],
  );
  return new Map(rows.map(({ record, at }) => [record, new Date(at)]));
}

async function linesOf(here: Host, { path, languages, of }: Piece, limit: number): Promise<Line[]> {
  // In each language, and where everybody gets their own.
  const all = (at: string, changed?: Date): Line[] =>
    (languages.length > 1 ? ["", ...languages.map((one) => `/${one}`)] : [""]).map((lead) => ({
      address: new URL(`${lead}${at}`.replace(/(?<=.)\/$/, ""), here.url).href,
      changed,
    }));
  if (!of) return all(path);
  const { model, where, skip } = of;
  const rows: Row[] = await asStranger(here, () =>
    // The oldest first: what is new only changes the last file.
    model.list({ ...(where && { where }), order: "created", limit, skip }),
  );
  const changes = await changesOf(
    here,
    model.name,
    rows.map(({ id }) => id),
  );
  return rows.flatMap((row) => {
    const at = addressOf(path, row);
    return at === undefined ? [] : all(at, changes.get(row.id));
  });
}

/** `/sitemap.xml`: every page, or where the files with them are. `/sitemap/2.xml`: the second of these. */
export async function sitemap(site: Site, part?: number, most = MOST): Promise<string> {
  const { files, size } = await piecesOf(site, most);
  if (part === undefined && files.length > 1)
    return xml(
      "sitemapindex",
      "sitemap",
      files.map((_, at) => ({ address: new URL(`/sitemap/${at + 1}.xml`, site.here.url).href })),
    );
  const file = files[(part ?? 1) - 1];
  if (!file && part !== undefined) throw new SawhorseError("not_found", "There is no such part.");
  const lines: Line[] = [];
  for (const one of file ?? []) lines.push(...(await linesOf(site.here, one, size)));
  return xml("urlset", "url", lines);
}
