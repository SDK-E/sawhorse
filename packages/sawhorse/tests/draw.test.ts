import { formatDateTime, pluralize, timeAgo, today } from "@sdk-e/sawhorse-helpers";
import { LoadState, useAsk, useList } from "@sdk-e/sawhorse-screens/live";
import { model, field } from "@sdk-e/sawhorse-core";
import { createElement, type ReactElement } from "react";
import { expect, it } from "vitest";
import { createDraw } from "../src/draw.tsx";
import { draw as drawPage, visits } from "../src/html.ts";
import { knownIn } from "../src/prefetch.ts";

const CLOCK = { at: 0, zone: "UTC" };

const [first, second] = ["first", "second"].map((name) =>
  model({ name, fields: { title: field.text() } }),
);
/** Knows about the second list only once the first one is there. */
function Page() {
  const { rows } = useList(first!);
  useList(second!, { where: { title: (rows[0]?.id ?? "none") as string } });
  return createElement("p", null, "drawn");
}

const drawingOf = (page: () => unknown) =>
  createDraw({
    pages: [{ path: "/", load: async () => ({ default: page as never }) }],
    frames: {},
    kinds: {},
    languages: ["en"],
    words: [],
  });
/** Answers after a moment, and keeps what was asked for and how many at once. */
function slowly(answerOf: (address: string) => unknown = () => []) {
  const seen = { asked: [] as string[], open: 0, most: 0 };
  const ask = async (address: string) => {
    seen.asked.push(address);
    seen.most = Math.max(seen.most, ++seen.open);
    await new Promise((done) => setTimeout(done, 5));
    seen.open--;
    return answerOf(address);
  };
  return { seen, ask };
}
const here = new URL("http://here/");

it("asks side by side for what doesn't depend on each other, four at a time", async () => {
  const numbers = [1, 2, 3, 4, 5, 6, 7];
  const draw = drawingOf(() =>
    createElement("p", null, numbers.map((n) => useAsk<number>(`/api/${n}`)).join("-")),
  );
  const { seen, ask } = slowly((address) => Number(address.slice(5)));
  const drawn = await draw(here, "en", ask, "ann", CLOCK);
  expect(drawn!.body).toContain("<p>1-2-3-4-5-6-7</p>");
  expect(seen.asked).toEqual(numbers.map((n) => `/api/${n}`));
  expect(seen.most).toBe(4);
});

it("says what to do when a page asks with the moment it is drawn at, and doesn't go on for ever", async () => {
  let moment = 0;
  const draw = drawingOf(() => useAsk(`/api/trips?from=${++moment}`));
  const { seen, ask } = slowly();
  await expect(draw(here, "en", ask, "ann", CLOCK)).rejects.toThrow("take useNow() or useToday()");
  expect(seen.asked.length).toBeLessThan(50);
});

it("waits with what is made from an answer, and never asks with half of it", async () => {
  const draw = drawingOf(() => {
    const ann = useAsk<{ team: string }>("/api/ann");
    const team = useAsk<{ of: string }>(`/api/teams/${ann?.team}`);
    const plan = useAsk<{ name: string }>(team ? `/api/plans?of=${team.of}` : "");
    const bill = useAsk<{ sum: number }>(plan ? `/api/bills?for=${plan.name}` : "");
    const last = useAsk<string>(bill ? `/api/sums/${bill.sum}` : "");
    return createElement("p", null, last ?? "waiting");
  });
  const { seen, ask } = slowly((address) =>
    address.startsWith("/api/sums") ? "all there" : { team: "7", of: "x", name: "big", sum: 3 },
  );
  const drawn = await draw(here, "en", ask, "ann", CLOCK);
  expect(drawn!.body).toContain("<p>all there</p>");
  expect(seen.asked).toEqual([
    "/api/ann",
    "/api/teams/7",
    "/api/plans?of=x",
    "/api/bills?for=big",
    "/api/sums/3",
  ]);
  expect(Object.keys(drawn!.known)).toEqual(seen.asked);
});

it("minds only the page that is sent: not its mistakes, questions and missing things while it waited", async () => {
  const { useContext } = await import("react");
  const { VisitContext } = await import("@sdk-e/sawhorse-screens/live");
  const draw = drawingOf(() => {
    const { miss } = useContext(VisitContext);
    const ann = useAsk<{ name: string }>("/api/ann");
    const other = useAsk(ann ? "/api/there" : "/api/not-yet");
    if (!ann) miss?.();
    if (!other) throw new Error("drawn without its answer");
    return createElement("p", null, ann!.name);
  });
  const drawn = await draw(here, "en", slowly(() => ({ name: "Ann" })).ask, "ann", CLOCK);
  expect(drawn!.body).toContain("<p>Ann</p>");
  expect(drawn!.missing).toBe(false);
  expect(Object.keys(drawn!.known)).toEqual(["/api/ann", "/api/there"]);
});

/** A list of everybody, one of this visitor alone, and something read by an action. */
function Mine() {
  const rows = useAsk<string[]>("/api/all");
  const me = useAsk<{ id: string }>("/api/me");
  const own = useAsk<string[]>(me ? `/api/own/${me.id}` : "");
  const told = useAsk<string>("/api/actions/tell");
  rounds++;
  return createElement("p", null, rows && own && told ? "all there" : "waiting");
}
let rounds = 0;
const all = (who: string) => `/api/actions/tell /api/all /api/me /api/own/${who}`;

it("draws a page once when it knows what it will ask for, and never asks what only somebody else did", async () => {
  const draw = drawingOf(Mine);
  const visit = async (who: string) => {
    rounds = 0;
    const { seen, ask } = slowly((address) => (address === "/api/me" ? { id: who } : ["x"]));
    const drawn = await draw(here, "en", ask, who, CLOCK);
    expect(drawn!.body).toContain("all there");
    expect(Object.keys(drawn!.known)).toHaveLength(4);
    return [rounds, seen.asked.toSorted().join(" ")];
  };
  expect(await visit("ann")).toEqual([3, all("ann")]);
  expect(await visit("ann")).toEqual([1, all("ann")]);
  expect(await visit("ben")).toEqual([3, all("ben")]);
  // What two had asked is there at once now, and only Cleo's own and the action are missing.
  expect(await visit("cleo")).toEqual([2, all("cleo")]);
  expect(await visit("ben")).toEqual([2, all("ben")]);
});

it("forgets what it asked ahead in vain", async () => {
  let asks = ["/api/a", "/api/b"];
  const draw = drawingOf(() => createElement("p", null, asks.map((one) => useAsk(one)).length));
  const visit = async () => {
    const { seen, ask } = slowly(() => 1);
    await draw(here, "en", ask, "ann", CLOCK);
    return seen.asked;
  };
  await visit();
  asks = ["/api/a"];
  expect(await visit()).toEqual(["/api/a", "/api/b"]);
  expect(await visit()).toEqual(["/api/a"]);
});

it("keeps two visitors apart who open the same page at the same moment", async () => {
  const draw = createDraw({
    pages: [{ path: "/", load: async () => ({ default: Page }) }],
    frames: {},
    kinds: {},
    languages: ["en"],
    words: [],
  });
  const visit = async (who: string) => {
    const asked: string[] = [];
    const drawing = await draw(
      new URL("http://here/"),
      "en",
      async (address) => {
        asked.push(address);
        await new Promise((done) => setTimeout(done, 5));
        return [{ id: `${who}-only` }];
      },
      who,
      CLOCK,
    );
    return { asked, said: JSON.stringify(drawing!.known) };
  };
  for (let round = 0; round < 3; round++) {
    const [ann, ben] = await Promise.all([visit("ann"), visit("ben")]);
    expect(ann.said).toContain("ann-only");
    expect(ann.said).not.toContain("ben");
    expect(ben.said).not.toContain("ann");
    expect(ann.asked.join()).toContain("ann-only");
    expect(ann.asked.join()).not.toContain("ben");
    expect(ben.asked.join()).not.toContain("ann");
  }
});

it("loads the words of the project that the page belongs to, and of the main one", async () => {
  const asked: string[] = [];
  const words = (at: string | undefined, language: string) => ({
    at,
    language,
    load: async () => ({ default: (asked.push(`${at} ${language}`), {}) }),
  });
  const draw = createDraw({
    pages: ["", "/shop", "/shopping"].map((at) => ({
      path: at || "/",
      at,
      load: async () => ({ default: Page }),
    })),
    frames: {},
    kinds: {},
    languages: ["en", "fr", "de"],
    words: [undefined, "", "/shop", "/shopping"].flatMap((at) => [
      words(at, "fr"),
      words(at, "de"),
    ]),
  });
  const open = (path: string) =>
    draw(new URL(path, "http://here"), "fr", async () => [], "ann", CLOCK);
  await open("/");
  expect(asked.splice(0)).toEqual(["undefined fr", " fr"]);
  await open("/shop");
  expect(asked.splice(0)).toEqual(["/shop fr"]);
});

const paperThatTells = (of: Request, asked: [Request, Request][]) => ({
  name: "Here",
  languages: ["en"],
  script: "/a.js",
  path: "/",
  draw: async () => async (_url: URL, _language: string, ask: (address: string) => unknown) => {
    await Promise.all([ask("/api/one"), ask("/api/two")]);
    return undefined as never;
  },
  answer: (request: Request) => {
    asked.push([of, visits.get(request)!]);
    return Response.json([]);
  },
});

it("knows which visit each thing was asked for, and mixes no two visits", async () => {
  const asked: [Request, Request][] = [];
  const people = ["ann", "ben"].map(
    (cookie) => new Request("http://here/", { headers: { cookie } }),
  );
  await Promise.all(people.map((one) => drawPage(one, paperThatTells(one, asked))));
  expect(asked).toHaveLength(4);
  for (const [of, visit] of asked) expect(visit).toBe(of);
});

it("tells the page when it was drawn and from which models, so that it asks for nothing twice", async () => {
  const answers = { "/api/models/order": "order,garden", "/api/models/note": "note" };
  const known = { "/api/models/order": [{ id: "a</script>" }], "/api/models/note": [] };
  const before = Date.now();
  const { html } = await drawPage(new Request("http://here/"), {
    name: "Here",
    languages: ["en"],
    script: "/a.js",
    path: "/",
    draw: async () => async (_url, _language, ask) => {
      await Promise.all(Object.keys(answers).map(ask));
      return { head: "", body: "", known, missing: false };
    },
    answer: async ({ url }) => {
      const models = answers[new URL(url).pathname as keyof typeof answers];
      return Response.json([], { headers: { "x-models": models } });
    },
  });
  const said = JSON.parse(/id="known">(.*?)<\/script>/.exec(html)![1]!);
  const { at, from, zone } = said.drawn;
  expect(zone).toBe("UTC");
  expect(from).toEqual({ "/api/models/order": "order,garden" });
  expect(at).toBeGreaterThanOrEqual(before);
  const page = { getElementById: () => ({ textContent: JSON.stringify(said) }) };
  expect(knownIn(page as never, 7)).toEqual({
    ...known,
    drawn: { at, region: "en", from, zone, asked: 7 },
  });
  expect(knownIn({ getElementById: () => null } as never, 7)).toEqual({});
});

// Two folders, each inside the other: the page goes down without end.
function Folder({ at = 1 }: { at?: number }): ReactElement {
  useAsk(`/api/folder/${at}`);
  return createElement("div", null, createElement(Folder, { at: at + 1 }));
}
const later = () => new Promise((done) => setTimeout(done, 0));

it("stops a page that never comes to an end, and says why", async () => {
  const draw = createDraw({
    pages: [{ path: "/", load: async () => ({ default: () => createElement(Folder) }) }],
    frames: {},
    kinds: {},
    languages: ["en"],
    words: [],
  });
  const drawn = draw(new URL("http://here/"), "en", later, "ann", CLOCK);
  await expect(drawn).rejects.toThrow(
    /more and more while it is drawn, the last was \/api\/folder\//,
  );
});

it("does not draw a page inside a page", async () => {
  // What a page asks for may be the address of a page: its own, or one that asks for the first again.
  let drawn = 0;
  const paper = {
    name: "Here",
    languages: ["en"],
    script: "/a.js",
    path: "/",
    draw: async () => async (_url: URL, _language: string, ask: (address: string) => unknown) => {
      if (++drawn < 20) await ask("/other");
      return undefined as never;
    },
    answer: async (request: Request): Promise<Response> =>
      new Response((await drawPage(request, paper)).html),
  };
  const { html } = await drawPage(new Request("http://here/"), paper);
  expect(drawn).toBe(1);
  expect(html).toContain('<div id="root"></div>');
});

const One = () =>
  createElement(LoadState<{ name: string } | null | undefined>, {
    of: useAsk<{ name: string }>("/api/actions/one"),
    children: ({ name }) => createElement("p", null, name),
  });
const visit = async (answer: () => Response) => {
  const { html, missing } = await drawPage(new Request("http://here/"), {
    name: "Here",
    languages: ["en"],
    script: "/a.js",
    path: "/",
    draw: async () =>
      createDraw({
        pages: [{ path: "/", load: async () => ({ default: One }) }],
        frames: {},
        kinds: {},
        languages: ["en"],
        words: [],
      }),
    answer: async () => answer(),
  });
  return [missing, /nothing at this address|Ada|Loading/.exec(html)?.[0]];
};
const refused = (status: number) => () => Response.json({ error: {} }, { status });
it("says 404 for a page whose one record isn't there, and keeps quiet about a server that is out of breath", async () => {
  expect(await visit(() => Response.json({ name: "Ada" }))).toEqual([false, "Ada"]);
  expect(await visit(refused(404))).toEqual([true, "nothing at this address"]);
  expect(await visit(refused(503))).toEqual([false, "Loading"]);
});

const Told = () =>
  createElement(
    "p",
    null,
    [
      `${formatDateTime("2026-12-31T22:10:00Z")} · ${timeAgo("2026-12-31T22:10:00Z")} · ${today()}`,
      pluralize(2, "{0} seat", "{0} seats"),
    ].join(" · "),
  );
it("writes days, hours and plurals for the reader, as at the moment the page was asked for", async () => {
  const words = { "{0} seats": { one: "{0} place", other: "{0} places" } };
  const draw = createDraw({
    pages: [{ path: "/", load: async () => ({ default: Told }) }],
    frames: {},
    kinds: {},
    languages: ["en", "fr"],
    words: [{ language: "fr", load: async () => ({ default: words }) }],
  });
  const at = Date.parse("2026-12-31T23:10:00Z");
  const url = new URL("http://here/");
  const [fr, en] = await Promise.all(
    ["fr", "en"].map((language) => draw(url, language, async () => [], "ann", { at, zone: "UTC" })),
  );
  expect(fr!.body).toContain("31 déc. 2026, 22:10 · il y a 1 heure · 2026-12-31 · 2 places");
  expect(en!.body).toContain("Dec 31, 2026, 10:10 PM · 1 hour ago · 2026-12-31 · 2 seats");
});
