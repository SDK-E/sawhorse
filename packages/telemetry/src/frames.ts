import { readFile } from "node:fs/promises";
import { SourceMap } from "node:module";
import { basename, dirname, join } from "node:path";
import type { StackFrame } from "@sentry/core";

/** A place in a script of the project: `at pay (https://shop.example/assets/a.js:1:20)` of Chrome, `pay@https://…` of Firefox and Safari. */
const LINE = /^\s*(?:at )?(.*?)[ @(]*https?:\/\/[^/\s]+(\/assets\/[\w.-]+\.js)[^\s:]*:(\d+):(\d+)/;
/** A build makes few long lines of all files. Beside the program it keeps what each place was before. */
async function mapOf(script: string): Promise<SourceMap | undefined> {
  const at = join(dirname(process.argv[1] ?? ""), "maps", `${basename(script)}.map`);
  const map = await readFile(at, "utf8").catch(() => undefined);
  return map ? new SourceMap(JSON.parse(map)) : undefined;
}

/** The places an error came through in a browser, the last one at the end, each in the file somebody wrote. Empty: it came through none of ours. */
export async function framesOf(stack: string): Promise<StackFrame[]> {
  const places = stack.split("\n").flatMap((line) => {
    const [, name, file, row, column] = LINE.exec(line) ?? [];
    return file ? [{ function: name || "?", filename: file, lineno: +row!, colno: +column! }] : [];
  });
  const maps = new Map<string, SourceMap | undefined>();
  for (const { filename } of places)
    if (!maps.has(filename)) maps.set(filename, await mapOf(filename));
  return places.map((place) => before(place, maps.get(place.filename))).toReversed();
}

type Place = { function: string; filename: string; lineno: number; colno: number };
function before(place: Place, map: SourceMap | undefined): StackFrame {
  const was = map?.findEntry(place.lineno - 1, place.colno - 1);
  if (!map || !was || !("originalSource" in was)) return { ...place, in_app: true };
  const file = was.originalSource;
  const { sources, sourcesContent } = map.payload;
  const code = sourcesContent[sources.indexOf(file)]?.split("\n")[was.originalLine];
  return {
    // Node says the name too, and its types don't.
    function: (was as { name?: string }).name ?? place.function,
    filename: file.replace(/^(\.\.\/)+/, ""),
    lineno: was.originalLine + 1,
    colno: was.originalColumn + 1,
    in_app: !file.includes("node_modules/"),
    ...(code && { context_line: code.slice(0, 300) }),
  };
}
