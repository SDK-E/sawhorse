import { agent } from "@sdk-e/sawhorse-agents";
import { action, field, model, tool } from "@sdk-e/sawhorse-core";
import { expect, test } from "vitest";
import { draw } from "../src/html.ts";
import { ALONE, isServerFile, pagesOf, thingsIn } from "../src/find.ts";
import { match } from "../src/match.ts";
import { linksWithin, pageAt } from "../src/page.tsx";
import { splitPath, translator } from "../src/words.ts";

const roll = tool({ name: "roll", execute: () => 4 });

test("a file says what is wrong with it, with its name and the repair", () => {
  expect(() => thingsIn({ "src/agents/mechanic.ts": { mechanic: () => {} } })).toThrow(
    "src/agents/mechanic.ts exports mechanic, which is no agent. Write: export const something = agent(",
  );
  expect(() => thingsIn({ "src/tools/empty.ts": {} })).toThrow("exports nothing");
  expect(() => thingsIn({ "src/agents/roll.ts": { roll } })).toThrow(
    'src/agents/roll.ts brings the tool "roll". It belongs in src/tools.',
  );
});

test("two of the same name are both named", () => {
  const other = action({ name: "roll", execute: () => 5 });
  expect(() =>
    thingsIn({ "src/tools/roll.ts": { roll }, "src/actions/roll.ts": { other } }),
  ).toThrow('Two things are called "roll": src/tools/roll.ts and src/actions/roll.ts.');
});

test("what a model can do is handed on in src/actions, and nothing else of it", () => {
  const boat = model({ name: "boat", fields: { name: field.text() } });
  const things = thingsIn({
    "src/actions/boats.ts": { addBoat: boat.tools.create },
    "src/models/boat.ts": { boat },
  });
  const known = Object.fromEntries(things.map(({ name, kind, file }) => [name, `${kind} ${file}`]));
  expect(known["create-boat"]).toBe("action src/actions/boats.ts");
  expect(known["remove-boat"]).toBe("tool src/models/boat.ts");
});

test("a tool that only stands in an agent's file is known; one with its own file keeps that file", () => {
  const helper = agent({ name: "helper", tools: { roll } });
  const own = { "src/agents/helper.ts": { helper } };
  expect(thingsIn(own).map(({ kind, name }) => `${kind} ${name}`)).toEqual([
    "agent helper",
    "tool roll",
  ]);
  const files = thingsIn({ ...own, "src/tools/roll.ts": { roll } });
  expect(files.find(({ name }) => name === "roll")?.file).toBe("src/tools/roll.ts");
});

test("the browser gets only the names of what is on the server", () => {
  expect(isServerFile("src/tools/deep/roll.ts")).toBe(true);
  expect(isServerFile("src/pages/index.tsx")).toBe(false);
  expect(isServerFile("../desk/src/tools/roll.ts")).toBe(false);
  expect(isServerFile("../desk/src/tools/roll.ts", [{ at: "/desk", dir: "../desk/" }])).toBe(true);
});

test("the path of a page is its address", () => {
  expect(match("/orders/:id", "/orders/a%20b")).toEqual({ id: "a b" });
  expect(match("/orders/:id", "/orders")).toBeUndefined();
  expect(match("/", "/")).toEqual({});
});

test("an address without a blank is found before one with it, also when an add-on brings it", () => {
  const settings = { name: "settings", pages: { "/admin/settings": "b" }, begin: () => ({}) };
  const admin = { name: "admin", pages: { "/admin/:part": "a", "/admin": "a" }, begin: () => ({}) };
  const paths = pagesOf("/nowhere", { parts: ALONE, addOns: [admin, settings] }).map(
    ({ path }) => path,
  );
  expect(paths).toEqual(["/admin", "/admin/settings", "/admin/:part", "/sign-in"]);
});

const load = async () => ({ default: () => null });
test("a page is found in a project joined at its own place, and in one joined at the root", () => {
  const paths = ["/", "/shop/orders/:id", "//prices", "//:town", "/:any/more"];
  const all = {
    pages: paths.map((path) => ({ path, load })),
    frames: {},
    kinds: {},
    languages: ["en", "fr"],
    words: [],
  };
  const at = (address: string) => pageAt(all, address)?.path;
  expect(
    ["/", "/fr", "/shop/orders/7", "/prices", "/fr/prices", "/rome", "/x/more"].map(at),
  ).toEqual(["/", "/", "/shop/orders/:id", "//prices", "//prices", "//:town", "/:any/more"]);
  expect(at("/shop/nothing")).toBeUndefined();
});

test("a sentence is said in another language, with what changes in its place", () => {
  const say = translator({ "Only {0} of {1} left?": "{1}: plus que {0} ?", Yes: "Oui" });
  expect(["Yes", "Only 2 of 5 left?", "No"].map(say)).toEqual(["Oui", "5: plus que 2 ?", "No"]);
  expect(splitPath("/fr", ["en", "fr"])).toEqual({ language: "fr", path: "/" });
  expect(splitPath("/friday", ["en", "fr"])).toEqual({ language: undefined, path: "/friday" });
});

test("where only a part is translated, the other pages stay in the usual language", async () => {
  const paper = { name: "shop", languages: ["en", "fr"], translated: ["/shop"], script: "/s.js" };
  const page = async (path: string) => {
    const asked = new Request(`http://x${path}`, { headers: { "accept-language": "fr" } });
    const bare = {
      ...paper,
      path,
      answer: () => new Response(),
      draw: async () => Promise.reject(new Error("bare")),
    };
    return (await draw(asked, bare)).html;
  };
  expect(await page("/shop/one")).toMatch(/lang="fr".*hreflang="fr"/s);
  for (const path of ["/", "/shopping"])
    expect(await page(path)).toMatch(/lang="en"(?!.*hreflang)/s);
});

test("each part of a project may have its own languages", async () => {
  const bare = {
    name: "shop",
    languages: ["en", "fr", "ar"],
    translated: { "/": ["en", "fr"], "/shop": ["en", "fr", "ar"] },
    script: "/s.js",
    answer: () => new Response(),
    draw: async () => Promise.reject(new Error("bare")),
  };
  const spoken = async (path: string, asks: string) => {
    const asked = new Request(`http://x${path}`, { headers: { "accept-language": asks } });
    return /lang="(..)"/.exec((await draw(asked, { ...bare, path })).html)?.[1];
  };
  expect(await spoken("/shop/one", "ar")).toBe("ar");
  expect(await spoken("/shopping", "ar")).toBe("en");
  expect(await spoken("/shopping", "fr")).toBe("fr");
});

const icons = async (head: string) => {
  const bare = {
    name: "shop",
    languages: ["en"],
    path: "/",
    script: "/s.js",
    answer: () => new Response(),
    draw: async () => async () => ({ head, body: "", known: {}, missing: false }),
  };
  const { html } = await draw(new Request("http://x/"), bare);
  return html.match(/<link rel="icon"[^>]*>/g);
};

test("a page that brings its own sign for the tab gets no empty one beside it", async () => {
  expect(await icons("")).toEqual(['<link rel="icon" href="data:," />']);
  const own = '<link rel="icon" href="/sign.svg"/>';
  expect(await icons(own)).toEqual([own]);
});

const page = (path: string, at: string) => ({ path, at, load });
test("a link in a project joined at the root stays on this computer, one in a shop leads into the shop", () => {
  const all = {
    pages: [
      page("//", "/"),
      page("//prices", "/"),
      page("/shop/orders", "/shop"),
      page("/shop", "/shop"),
    ],
    frames: {},
    kinds: {},
    languages: ["en", "fr"],
    words: [],
  };
  const root = ["/prices", "/prices?of=7", "/", "/shop/orders", "https://x.example"];
  expect(root.map(linksWithin(all, "/"))).toEqual(root);
  expect(["/prices", "/"].map(linksWithin(all, "/", "fr"))).toEqual(["/fr/prices", "/fr"]);
  expect(["/orders", "/", "/prices"].map(linksWithin(all, "/shop"))).toEqual([
    "/shop/orders",
    "/shop",
    "/prices",
  ]);
});
