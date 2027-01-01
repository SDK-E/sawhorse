import { field, model, type Model } from "@sdk-e/sawhorse-core";
import { afterAll, beforeAll, expect, test } from "vitest";
import { sitemap } from "../src/sitemap.ts";
import { build, type House } from "./house.ts";

const recipe = model({
  name: "recipe",
  read: "when:published",
  fields: {
    title: field.text(),
    slug: field.text().optional(),
    body: field.longText().default(""),
    published: field.boolean(),
  },
});
const PAGES = {
  "/": ["en", "fr"],
  "/about": ["en"],
  "/write": ["en"],
  "/writers": ["en"],
  "/recipes/:slug": ["en", "fr"],
  "/notes/:id": ["en"],
};
const feeds = {
  "/feed.xml": { of: recipe, title: "Fish & chips", page: "/recipes/:slug" },
  "/feed.json": {
    of: "recipe",
    title: "All",
    page: "/recipes/:slug",
    item: ({ title, body }: { title: string; body: string }) => ({ title, html: `<p>${body}</p>` }),
  },
  "/feed.atom": { of: "recipe", title: "One", page: "/recipes/:slug", limit: 1 },
};

let house: House;
const addresses = (xml: string) =>
  [...xml.matchAll(/<loc>(.*?)<\/loc>/g)].map(([, one]) =>
    one!.replace("https://kitchen.example", ""),
  );
beforeAll(async () => {
  house = await build([recipe], PAGES, {
    pages: { "/recipes/:slug": recipe },
    feeds,
    hide: ["/write"],
    block: ["GPTBot"],
  });
  await house.write(async () => {
    await recipe.create({ title: "Soup <b>", slug: "soup & bread", published: true, body: "Hot" });
    await recipe.create({ title: "Secret", slug: "secret", published: false });
    await recipe.create({ title: "No address", published: true });
  });
  await house.write(() => recipe.create({ title: "Pie", slug: "pie", published: true }));
});
afterAll(() => house.machine.close());

test("the map has every page a stranger may see, in each of its languages, and nothing else", async () => {
  const { text, type } = await house.read("/sitemap.xml");
  expect(type).toBe("application/xml; charset=utf-8");
  expect(addresses(text)).toEqual([
    "/",
    "/en",
    "/fr",
    "/about",
    "/writers",
    "/recipes/soup%20%26%20bread",
    "/en/recipes/soup%20%26%20bread",
    "/fr/recipes/soup%20%26%20bread",
    "/recipes/pie",
    "/en/recipes/pie",
    "/fr/recipes/pie",
  ]);
  expect(text.match(/<lastmod>\d{4}-\d\d-\d\dT/g)).toHaveLength(6);
});

test("a map that is too long is cut in files, and the first says where they are", async () => {
  const site = {
    here: house.here,
    isHidden: () => false,
    filled: [{ path: "/recipes/:slug", model: recipe as unknown as Model, where: undefined }],
  };
  expect(addresses(await sitemap(site, undefined, 6))).toEqual([
    "/sitemap/1.xml",
    "/sitemap/2.xml",
    "/sitemap/3.xml",
  ]);
  expect(addresses(await sitemap(site, 1, 6))).toContain("/about");
  expect(addresses(await sitemap(site, 2, 6))).toEqual(
    ["", "/en", "/fr"].map((lead) => `${lead}/recipes/soup%20%26%20bread`),
  );
  await expect(sitemap(site, 9, 6)).rejects.toThrow("no such part");
});

test("robots hear what to leave alone, and some stay out", async () => {
  const { text, type } = await house.read("/robots.txt");
  expect(type).toBe("text/plain; charset=utf-8");
  expect(text).toContain("User-agent: GPTBot\nDisallow: /\n\nUser-agent: *\nDisallow: /write$\n");
  expect(text).toContain("Disallow: /fr/write/\n");
  expect(text).not.toContain("Disallow: /write\n");
  expect(text).toContain("\nSitemap: https://kitchen.example/sitemap.xml\n");
});

test("a feed tells of the newest that anybody may see, in three forms", async () => {
  const rss = await house.read("/feed.xml");
  expect(rss.type).toBe("application/rss+xml; charset=utf-8");
  expect(rss.text).toContain("<title>Fish &amp; chips</title>");
  expect(rss.text).toContain("<link>https://kitchen.example/recipes/pie</link>");
  expect(rss.text).not.toContain("Secret");
  expect(rss.text).toContain("<title><![CDATA[Soup <b>]]></title>");
  const { items } = JSON.parse((await house.read("/feed.json")).text);
  expect(items).toMatchObject([
    { title: "Pie", url: "https://kitchen.example/recipes/pie" },
    { title: "Soup <b>", content_html: "<p>Hot</p>" },
  ]);
  const atom = await house.read("/feed.atom");
  expect(atom.text.match(/<entry>/g)).toHaveLength(1);
});

test("a copy to try things on is hidden whole", async () => {
  const quiet = await build([recipe], PAGES, { hide: ["/"] });
  expect((await quiet.read("/robots.txt")).text).toBe("User-agent: *\nDisallow: /\n");
  expect(addresses((await quiet.read("/sitemap.xml")).text)).toEqual([]);
  await quiet.machine.close();
});

test("what can't be right is said when the project starts", async () => {
  await expect(build([recipe], PAGES, { pages: { "/recipes/:name": recipe } })).rejects.toThrow(
    '/recipes/:name needs "name"',
  );
  await expect(build([recipe], PAGES, { pages: { "/a/:id": "recipes" } })).rejects.toThrow(
    'no model "recipes"',
  );
});
