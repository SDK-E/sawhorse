import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, expect, test } from "vitest";
import { Gate, isOneOf } from "../src/gate.ts";
import { Visits } from "../src/visits.ts";

const asked: string[] = [];
const PAGES: Record<string, string> = {
  "/": `<title>Shop</title><h1>Tea</h1><a href="/green#top">Green tea</a>
<form action="/order"><label>Your name <input name="who"></label>
<label>Size <select name="size"><option>Small<option>Large</select></label>
<button>Order "now"</button></form><a href="/new" target="_blank">News</a>`,
  "/order": "<title>Thanks</title><p>Thank you</p>",
  "/green": `<title>Green</title><p>${"leaf ".repeat(4000)}</p><p>the end</p>`,
  "/new": "<title>News</title><p>Nothing new</p>",
  "/late": `<title>Late</title><p id=a>Wait</p><script>setTimeout(() => (a.textContent = "Here it is"), 300)</script>`,
};
const shop = createServer(({ url = "", headers }, answer) => {
  asked.push(url);
  const { pathname } = new URL(url, "http://shop");
  const page = PAGES[pathname];
  answer
    .writeHead(page ? 200 : 404, {
      "content-type": "text/html; charset=utf-8",
      "set-cookie": "been=here",
    })
    .end(`${page ?? "<title>Gone</title>"}<p>cookie: ${headers.cookie ?? "none"}</p>`);
});
let home = "";
let site = "";
let visits: Visits;
beforeAll(async () => {
  await new Promise<void>((ready) => shop.listen(0, "127.0.0.1", ready));
  site = `127.0.0.1:${(shop.address() as AddressInfo).port}`;
  home = `http://${site}/`;
  visits = new Visits({ sites: [site], most: 2, program: undefined, language: "fr" });
});
afterAll(async () => {
  await visits.close();
  shop.close();
});
const refOf = (page: string, words: string) =>
  new RegExp(`${words}.*\\[ref=(\\w+)\\]`).exec(page)?.[1] ?? "";

test("it reads a page, fills a form and sees what came of it", async () => {
  await visits.in("one", async (visit) => {
    const { title, page, more } = await visit.open(home);
    expect([title, more]).toEqual(["Shop", 0]);
    expect(page).toContain("Green tea");
    const on = (words: string) => ({ ref: refOf(page, words), name: words });
    const seen = await visit.use(home, [
      { do: "type", ...on("Your name"), text: "Zoë" },
      { do: "choose", ...on("Size"), text: "Large" },
      { do: "press", ref: refOf(page, "Order"), name: `Order "now"` },
    ]);
    expect([seen.title, seen.address]).toEqual(["Thanks", `${home}order?who=Zo%C3%AB&size=Large`]);
  });
}, 30_000);

test("what a person said yes to is what happens: another page or another name ends it", async () => {
  await visits.in("one", async (visit) => {
    const { page } = await visit.open(home);
    const ref = refOf(page, "Order");
    const press = (name: string) => visit.use(home, [{ do: "press", ref, name }]);
    await expect(press("Read more")).rejects.toThrow(`isn't "Read more" here, but "Order`);
    await expect(
      visit.use(`${home}green`, [{ do: "press", ref, name: `Order "now"` }]),
    ).rejects.toThrow("is open, and not");
    const news = await visit.use(home, [{ do: "press", ref: refOf(page, "News"), name: "News" }]);
    expect(news.title).toBe("News");
  });
});

test("links that stood on a page are known, others aren't; long pages come in parts", async () => {
  await visits.in("one", async (visit) => {
    await visit.open(home);
    expect([visit.knows(`${home}green`), visit.knows(`${home}green?card=1234`)]).toEqual([
      true,
      false,
    ]);
    const first = await visit.open(`${home}green`);
    expect(first.more).toBeGreaterThan(5000);
    expect(visit.read(12_000).page).toContain("the end");
    expect((await visit.open(`${home}late`)).page).toContain("Here it is");
    expect((await visit.open(`${home}nowhere`)).title).toBe("404 Gone");
  });
});

test("each answer has its own cookies, and more than there is place for wait or take the place of an idle one", async () => {
  const cookie = (answer: string) =>
    visits.in(answer, async (visit) => /cookie: ([\w=]+)/.exec((await visit.open(home)).page)?.[1]);
  expect(await cookie("two")).toBe("none");
  expect(await cookie("two")).toBe("been=here");
  expect(await Promise.all([cookie("three"), cookie("four"), cookie("five")])).toEqual([
    "none",
    "none",
    "none",
  ]);
  expect(visits.of("two")).toBeUndefined();
});

test("no address inside the house, also not by a name, a picture or a script", async () => {
  const closed = new Visits({ sites: [], most: 1, program: undefined, language: "en" });
  const before = asked.length;
  await closed.in("one", async (visit) => {
    for (const host of [
      site,
      site.replace("127.0.0.1", "localhost"),
      "[::1]:80",
      "169.254.169.254",
      "[::ffff:127.0.0.1]:80",
      "0x7f000001",
      "10.0.0.1",
    ])
      expect((await visit.open(`http://${host}/`)).title).toMatch(/^403/);
    for (const address of [
      "file:///etc/passwd",
      "chrome://version",
      "javascript:alert(1)",
      "data:text/html,hi",
    ])
      await expect(visit.open(address)).rejects.toThrow("begins with https://");
    await expect(visit.open("https://localhost/")).rejects.toThrow("didn't open");
  });
  await closed.close();
  expect(asked.length).toBe(before);
}, 30_000);

test("the gate: a name is a site only as it was written", () => {
  const sites = ["shop.example", "*.mine.example", "localhost:3000"];
  const is = (address: string) => isOneOf(sites, address);
  expect(
    ["https://shop.example/a", "https://a.mine.example", "http://localhost:3000/b"].every(is),
  ).toBe(true);
  expect(
    [
      "https://eve-shop.example",
      "https://shop.example.eve.example",
      "https://mine.example",
      "http://localhost:4000",
      "https://shop.example@eve.example",
      "nothing",
    ].some(is),
  ).toBe(false);
  expect(Gate).toBeDefined();
});
