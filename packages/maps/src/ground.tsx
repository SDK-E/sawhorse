import { useEffect, useRef, useState } from "react";
import { ask, StatusText, useLanguage, useSay } from "sawhorse/react";
import type { Around } from "./distance.ts";
import type { Drawing } from "./draw.ts";
import { STYLE } from "./style.ts";

/** What the server says about the map. */
interface Said {
  style: Drawing["style"];
  parts: string;
  finds: boolean;
  start?: Around;
}
const asked = new Map<string, Promise<Said>>();
/** Asked once for each look and language. */
export function settingsOf(language: string, isDark = false): Promise<Said> {
  const path = `/api/maps/style?language=${language}${isDark ? "&dark" : ""}`;
  const said = asked.get(path) ?? (ask(path) as Promise<Said>);
  asked.set(path, said);
  said.catch(() => asked.delete(path));
  return said;
}

const isDark = (box: Element): boolean => getComputedStyle(box).colorScheme.includes("dark");

export interface GroundProps extends Omit<Drawing, "style" | "parts" | "start" | "say"> {
  /** In pixels. Left out: 380. */
  height?: number | undefined;
}
/** The map itself. What draws it, a quarter of a megabyte, comes once one is shown. */
export function Ground({ height = 380, ...drawing }: GroundProps) {
  const say = useSay();
  const language = useLanguage();
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<{ put: (places: Drawing["places"]) => void }>(undefined);
  const [isMissing, setMissing] = useState(false);
  const now = useRef(drawing);
  now.current = drawing;
  useEffect(() => {
    const place = box.current!;
    const night = matchMedia("(prefers-color-scheme: dark)");
    const left = new AbortController();
    const open = async () => {
      const [{ drawMap }, { style, parts, start }] = await Promise.all([
        import("./draw.ts"),
        settingsOf(language, isDark(place)),
      ]);
      const made = await drawMap(place, {
        ...now.current,
        style,
        parts,
        start,
        say,
        onMove: (view) => now.current.onMove?.(view),
        onPick: now.current.onPick && ((at) => now.current.onPick?.(at)),
      });
      if (left.signal.aborted) return made.end();
      map.current = made;
      left.signal.addEventListener("abort", made.end);
      const turn = async () => made.look((await settingsOf(language, isDark(place))).style);
      night.addEventListener("change", () => void turn(), { signal: left.signal });
    };
    open().catch((error: unknown) => {
      console.warn(error);
      setMissing(true);
    });
    return () => left.abort();
  }, [language, say]);
  const places = JSON.stringify(drawing.places);
  useEffect(() => map.current?.put(now.current.places), [places]);
  return (
    <>
      <style href="sawhorse-maps" precedence="default">
        {STYLE}
      </style>
      {isMissing && <StatusText status={{ text: say("The map can't be shown here.") }} />}
      <div ref={box} className="m-map" style={{ height }} hidden={isMissing} />
    </>
  );
}
