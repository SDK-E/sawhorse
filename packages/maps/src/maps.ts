import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { join } from "node:path";
import { SawhorseError, tool, z, type Action, type AddOn } from "sawhorse";
import type { Around } from "./distance.ts";
import { finderOf, type Finder, type Found } from "./find.ts";
import { ownMap } from "./own.ts";

/** Where the map comes from, and who finds places by their name. */
export interface MapsOptions {
  /** The address of a style for MapLibre, for bright pages and for dark ones. Left out: OpenFreeMap, which is free and needs no key. */
  style?: { light: string; dark?: string };
  /** A map of your own instead: a `.pmtiles` file of Protomaps, by its path or its address. Then nobody else hears who looks at it. */
  file?: string;
  /** What an empty map shows: the town most of your places are in, say. Left out: the whole earth. */
  start?: Around;
  /** Finds places by their name or address, in forms and for agents. Left out: people press on the map. */
  find?: Finder;
}

const FREE = {
  light: "https://tiles.openfreemap.org/styles/bright",
  dark: "https://tiles.openfreemap.org/styles/dark",
};
/** What the browser takes from here, so that it comes from the project itself and fits together. */
const PARTS: Record<string, { file: string; type: string }> = {
  "worker.js": { file: "maplibre-gl-worker.mjs", type: "text/javascript" },
  "map.css": { file: "maplibre-gl.css", type: "text/css" },
};
const require = createRequire(import.meta.url);
const { version: VERSION } = require("maplibre-gl/package.json") as { version: string };
const LONG = "public, max-age=31536000, immutable";

/** One of the parts. Its address has the version, so it is kept for good. */
async function partOf(name: string): Promise<Response | undefined> {
  const part = PARTS[name];
  if (!part) return;
  const path = new URL(`./${part.file}`, import.meta.resolve("maplibre-gl"));
  const headers = { "content-type": part.type, "cache-control": LONG };
  return new Response(await readFile(path), { headers });
}

/** Who finds places here, once the project has begun. */
let asked: ReturnType<typeof finderOf> | undefined;
/** For agents: places by their name or address. The project says who is asked, with `maps({ find })`. */
export const findPlace: Action<{ words: string }, Found[]> = tool({
  name: "find-place",
  description: "Finds places by their name or address, with latitude and longitude.",
  inputSchema: z.object({ words: z.string().min(2).max(200) }),
  effect: "read",
  execute({ words }) {
    if (asked) return asked(words, "en");
    throw new SawhorseError(
      "maps.no_service",
      "Say who finds places: maps({ find: { service } }).",
    );
  },
});

/** Maps on pages, a field for a place, and places found by their name. */
export const maps = ({ style = FREE, file, start, find }: MapsOptions = {}): AddOn => ({
  name: "maps",
  react: "@sdk-e/sawhorse-maps/react",
  words: join(import.meta.dirname, "../words"),
  begin({ machine, name, url }) {
    const own = file ? ownMap(file) : undefined;
    const finder = find && finderOf(find, machine, `${name} (${url})`);
    const styleOf = async (isDark: boolean, language: string) =>
      own ? own.style(isDark, language) : (isDark && style.dark) || style.light;
    asked = finder;
    return {
      things: finder ? [findPlace] : [],
      ready: async () => own?.isThere(),
      async answer(request, whoAsks) {
        const { pathname, searchParams } = new URL(request.url);
        const [what = "", ...rest] = pathname.split("/").slice(3);
        const language = searchParams.get("language") ?? "en";
        if (what === "style")
          return Response.json({
            style: await styleOf(searchParams.has("dark"), language),
            finds: Boolean(finder),
            start,
            parts: `/api/maps/${VERSION}`,
          });
        if (what === "tiles" && own) return own.tile(rest.map(Number));
        if (what === "find" && finder) {
          await whoAsks();
          return Response.json(await finder(searchParams.get("words") ?? "", language));
        }
        const part = await partOf(rest[0] ?? "");
        if (part) return part;
        throw new SawhorseError("not_found", "There is nothing here.");
      },
    };
  },
});
