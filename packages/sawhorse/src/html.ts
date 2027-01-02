import { hash } from "node:crypto";
import type { Drawn } from "@sdk-e/sawhorse-core/http";
import { usualZone } from "@sdk-e/sawhorse-core/part";
import { parseAccept } from "hono/utils/accept";
import { parse } from "hono/utils/cookie";
import type { Config } from "./config.ts";
import type { Draw, Drawing } from "./draw.tsx";
import { splitPath, translatorFor } from "./words.ts";

/** What a visitor chose before, kept in a cookie. */
const chosenIn = (headers: Headers, name: string): string | undefined =>
  parse(headers.get("cookie") ?? "", name)[name];

/** The language to answer in: that of the page they are on, else the one they chose, else what their browser asks for. */
export function languageOf(
  { headers }: Pick<Request, "headers">,
  languages: readonly string[],
): string {
  const chosen = chosenIn(headers, "language");
  const asked = parseAccept(headers.get("accept-language") ?? "").map(({ type }) => type);
  const ours = [headers.get("x-language"), chosen, ...asked].map((one) =>
    languages.find((language) => language.split("-")[0] === one?.split("-")[0]),
  );
  return ours.find(Boolean) ?? languages[0]!;
}

/** How dates and numbers are written where they live: whoever reads English in a British browser gets `en-GB`, and so 3/12 for the third of December. */
const regionOf = ({ headers }: Request, language: string): string =>
  parseAccept(headers.get("accept-language") ?? "")
    .map(({ type }) => type)
    .find((one) => /^[a-z]{2,3}-[a-z]{2}$/i.test(one) && one.startsWith(`${language}-`)) ??
  language;

/** Says what went wrong to whoever asks, in the language they read. */
export const sayIn =
  (languages: readonly string[]) =>
  (request: Request): ((text: string) => string) =>
    translatorFor(languageOf(request, languages));

/** The languages of a page. Of several beginnings the longest counts. */
export function languagesAt(
  path: string,
  { languages, translated = ["/"] }: Pick<PageRequest, "languages" | "translated">,
): readonly string[] {
  const said: Record<string, readonly string[]> = Array.isArray(translated)
    ? Object.fromEntries(translated.map((start) => [start, languages]))
    : translated;
  const isIn = (start: string) => `${path}/`.startsWith(`${start.replace(/\/$/, "")}/`);
  const nearest = Object.keys(said)
    .filter(isIn)
    .toSorted((a, b) => b.length - a.length)[0];
  return nearest === undefined ? languages.slice(0, 1) : said[nearest]!;
}

export type Answer = (request: Request) => Response | Promise<Response>;
/** What is needed to answer with a page. */
export interface PageRequest {
  name: string;
  languages: readonly string[];
  /** The beginnings of addresses whose pages are translated: `["/help"]`, or `{ "/help": ["en", "fr"] }`. Without it all are. */
  translated?: Config["translated"] | undefined;
  /** The one script of all pages. */
  script: string;
  /** The scripts and styles each page loads beside it. */
  more?: Readonly<Record<string, readonly string[]>>;
  /** The address with its placeholders, `/orders/:id`. */
  path: string;
  draw: () => Promise<Draw>;
  /** Answers what the page asks for while it is drawn, as the project would answer a browser. */
  answer: Answer;
}

/** There is nothing, or not for this visitor. `useAsk` in a browser counts the same ones as null. */
const NOTHING = [400, 401, 403, 404, 410, 422];

/** Stands for a visitor without saying who it is. */
const whoOf = (asked: Request) => hash("sha256", asked.headers.get("cookie") ?? "guest");
/** What a page asks for while it is drawn, each with the request that asked for the page. */
export const visits = new WeakMap<Request, Request>();

/** Draws a page as this visitor may see it. A page that can't be drawn without a browser is sent empty, and the browser draws it. */
export async function draw(asked: Request, paper: PageRequest): Promise<Drawn> {
  const url = new URL(asked.url);
  // A page asked for a page, perhaps for itself: drawn inside each other they would never end.
  if (visits.has(asked)) {
    warnOnce(
      `${url.pathname} was asked for by a page, and is one itself: ask for what begins with /api`,
    );
    return { html: "", missing: true };
  }
  const { language: said, path } = splitPath(url.pathname, paper.languages);
  const languages = languagesAt(path, paper);
  const language = said ?? languageOf(asked, languages);
  const shade = ["light", "dark"].find((one) => one === chosenIn(asked.headers, "shade"));
  const headers = new Headers(asked.headers);
  headers.set("x-language", language);
  const clock = { at: Date.now(), zone: usualZone(), region: regionOf(asked, language) };
  /** Which models an answer was made from. */
  const from: Record<string, string> = {};
  const refused: Record<string, string> = {};
  const ask = async (address: string) => {
    const request = new Request(new URL(address, url), { headers });
    visits.set(request, asked);
    const answer = await paper.answer(request);
    if (answer.status === 400) refused[address] = await answer.text();
    if (NOTHING.includes(answer.status)) return null;
    if (!answer.ok) throw new Error(`${address} says ${answer.status}`);
    const models = answer.headers.get("x-models");
    if (models?.includes(",")) from[address] = models;
    return answer.json();
  };
  const drawing = await paper
    .draw()
    .then((it) => it(url, language, ask, whoOf(asked), clock, shade))
    .catch((error: Error) =>
      warnOnce(`${paper.path} is empty for search engines: ${error.message}`, paper.path),
    );
  // Most likely a mistake in the page. What it only asked while it still waited for something else doesn't count.
  const wrong = Object.keys(refused).find((address) => drawing && address in drawing.known);
  if (wrong)
    warnOnce(`${paper.path} asked what is refused: ${refused[wrong]}`, `400 ${paper.path}`);
  return {
    html: html(
      { ...paper, shade },
      language,
      alternateLinks(languages, url, path),
      drawing && { ...drawing, known: { ...drawing.known, drawn: { ...clock, from } } },
    ),
    missing: drawing?.missing,
  };
}

const told = new Set<string>();
/** Warns once for each page, not for each visitor. */
function warnOnce(words: string, page = words): undefined {
  if (!told.has(page)) console.warn(`  ${words}`);
  told.add(page);
}

/** During a release a script may be gone, or not there yet. Then the page loads itself again, at most five times. */
const RELOAD =
  "(n=>{if(n<5){sessionStorage.again=n+1;setTimeout(()=>location.reload(),1500)}})(+(sessionStorage.again??0))";
/** Keeps what somebody presses, sends or chooses before the script has loaded, each once and in order. `doAgain` in client.tsx does it then. */
const EARLY = `<script>(()=>{const kept=new Map(),at={click:"a,button,[role=button],[role=tab],[role=switch],input:is([type=submit],[type=checkbox],[type=radio])",submit:"form",change:"select,[type=file]"},keep=e=>{const one=e.target.closest(at[e.type]);if(one&&one.tagName!=="A"){e.preventDefault();kept.set(one,one.value)}};for(const n in at)addEventListener(n,keep,true);window.early=()=>{for(const n in at)removeEventListener(n,keep,true);return kept}})()</script>`;
const EMPTY: Drawing = { head: "", body: '<div id="root"></div>', known: {}, missing: false };
/** Asks for all scripts of a page at once, and after its styles, so that one can read just as early. */
const askEarly = (files: readonly string[] = []): string =>
  `<script>for(const href of ${JSON.stringify(files.filter((one) => one.endsWith(".js")))})document.head.append(Object.assign(document.createElement("link"),{rel:"modulepreload",href}))</script>`;
/** For styles that say `light-dark()`, of which a build makes these two. */
const lit = (shade: string): string =>
  ["light", "dark"]
    .map((one) => `--lightningcss-${one}:${one === shade ? "initial" : " "};`)
    .join("") + `color-scheme:${shade}`;
/** The HTML document around every page. */
const html = (
  { name, script, more, path, shade }: PageRequest & { shade: string | undefined },
  language: string,
  links: string,
  { head, body, known } = EMPTY,
): string => `<!doctype html>
<html lang="${language}" dir="${directionOf(language)}"${shade ? ` style="${lit(shade)}"` : ""}>
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    ${head.includes("<title>") ? "" : `<title>${name.replace(/[<&]/g, "")}</title>`}
    ${more?.[path]?.map((one) => (one.endsWith(".css") ? `<link rel="stylesheet" href="${one}" onerror="${RELOAD}" />` : "")).join("") ?? ""}
    ${head}${links}${head.includes('rel="icon"') ? "" : `<link rel="icon" href="data:," />`}
    ${body === EMPTY.body ? "" : EARLY}
    ${more ? askEarly(more[path]) : ""}
    <script type="module" src="${script}" onerror="${RELOAD}"></script>
  </head>
  <body style="margin: 0">${body}<script type="application/json" id="known">${JSON.stringify(known).replaceAll("<", "\\u003c")}</script></body>
</html>`;

/** For search engines: where the same page is in the other languages. */
function alternateLinks(languages: readonly string[], { origin }: URL, path: string): string {
  const at = (language: string, lead: string) =>
    `<link rel="alternate" hreflang="${language}" href="${encodeURI(new URL(`${lead}${path}`.replace(/(?<=.)\/$/, ""), process.env["APP_URL"] ?? origin).href)}" />`;
  if (languages.length < 2) return "";
  return [at("x-default", ""), ...languages.map((one) => at(one, `/${one}`))].join("");
}

const directionOf = (language: string): string =>
  /^(ar|fa|he|ur)\b/.test(language) ? "rtl" : "ltr";
