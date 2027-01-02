import { channel, tracingChannel } from "node:diagnostics_channel";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { text } from "node:stream/consumers";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { trace } from "@opentelemetry/api";
import { afterAll, beforeAll, beforeEach, expect, test, vi } from "vitest";
import { telemetry } from "../src/index.ts";
import type { Here } from "../src/telemetry.ts";

/** Stands in for both services, and keeps what came. */
const came: { path: string; headers: object; body: string }[] = [];
let server: Server;
beforeAll(async () => {
  server = createServer(async (request, response) => {
    came.push({
      path: request.url ?? "",
      headers: request.headers,
      body: await text(request),
    });
    response.setHeader("content-type", "application/json").end("{}");
  });
  await new Promise<void>((done) => void server.listen(0, done));
  const { port } = server.address() as AddressInfo;
  vi.stubEnv("SENTRY_DSN", `http://key@localhost:${port}/7`);
  vi.stubEnv("OTEL_EXPORTER_OTLP_ENDPOINT", `http://localhost:${port}/otel`);
  vi.stubEnv("OTEL_EXPORTER_OTLP_HEADERS", "x-team=ours");
});
afterAll(() => void server.close());
beforeEach(() => void (came.length = 0));

const here = {
  name: "shop",
  url: "https://shop.example",
  pages: () => [{ path: "/orders/:id", languages: ["en", "fr"] }],
} as unknown as Here;
/** What was sent while this happened, and what the add-on still had at the end. */
async function sentBy(work: () => Promise<unknown>, more: Partial<Here> = {}) {
  const { end } = await telemetry().begin({ ...here, ...more });
  await work();
  await end?.();
  return came;
}
const requests = tracingChannel("sawhorse:request");
const calls = tracingChannel("sawhorse:call");
const ask = (path: string, status = 200, work = async () => {}) => {
  const about = { method: "GET", path, status: 0 };
  return requests.tracePromise(async () => {
    await work();
    about.status = status;
  }, about);
};
const call = (
  about: { id: string; parent: string | null; name: string; how: string },
  inside = async () => {},
) => calls.tracePromise(inside, { kind: "action", tries: 1, ...about });

interface Sent {
  name: string;
  traceId: string;
  spanId: string;
  parentSpanId?: string;
  status: { code: number };
  attributes: { key: string; value: Record<string, unknown> }[];
}
const spansIn = (all: typeof came): Sent[] =>
  all
    .filter(({ path }) => path === "/otel/v1/traces")
    .flatMap(({ body }) => JSON.parse(body).resourceSpans[0].scopeSpans)
    .flatMap(({ spans }) => spans);

test("each request is told by the page it was for, never by the address itself", async () => {
  const sent = await sentBy(async () => {
    await ask("/fr/orders/4711");
    await ask("/api/actions/pay");
    await ask("/wp-login.php", 404);
  });
  expect(spansIn(sent).map(({ name }) => name)).toEqual([
    "GET /orders/:id",
    "GET /api/actions/pay",
    "GET other",
  ]);
  expect(JSON.stringify(sent)).not.toMatch(/4711|wp-login/);
  expect(sent[0]?.headers).toMatchObject({ "x-team": "ours" });
  expect(sent[0]?.body).toContain('"stringValue":"shop"');
});

test("a call stands under the one that made it, and a failed one is marked", async () => {
  const sent = await sentBy(async () => {
    await call({ id: "1", parent: null, name: "pay", how: "done" });
    await call({ id: "2", parent: "1", name: "ask-the-bank", how: "failed" });
  });
  const [pay, bank] = spansIn(sent);
  expect(bank).toMatchObject({
    name: "ask-the-bank",
    traceId: pay?.traceId,
    parentSpanId: pay?.spanId,
  });
  expect([pay?.status.code ?? 0, bank?.status.code]).toEqual([0, 2]);
});

const own = async () => trace.getTracer("mine").startSpan("press the coffee").end();
test("what a project or a library measures itself stands where it happened", async () => {
  const sent = await sentBy(() => call({ id: "3", parent: null, name: "brew", how: "done" }, own));
  const [coffee, brew] = spansIn(sent);
  expect(coffee).toMatchObject({ name: "press the coffee", parentSpanId: brew?.spanId });
});

test("how long things take is added up too", async () => {
  const sent = await sentBy(() => ask("/orders/1"));
  const measures = sent.find(({ path }) => path === "/otel/v1/metrics")?.body;
  expect(measures).toContain("http.server.request.duration");
  expect(measures).toContain("/orders/:id");
});

const thoughts = tracingChannel("sawhorse:thought");
const reply = async () => "It is blue";
const attributesOf = (one: Sent | undefined) =>
  Object.fromEntries(
    (one?.attributes ?? []).map(({ key, value }) => [key, Object.values(value)[0]]),
  );
test("a model that was asked says which, how long, how many tokens and what it cost, and no word more", async () => {
  const think = {
    model: "anthropic/claude-x",
    agent: "helper",
    read: 900,
    written: 40,
    again: 800,
  };
  const sent = await sentBy(() =>
    call({ id: "9", parent: null, name: "helper", how: "done" }, async () => {
      await thoughts.tracePromise(reply, { ...think, cost: 0.25 });
      await thoughts.tracePromise(reply, { ...think, model: "stand-in" });
    }),
  );
  const [one, free, above] = spansIn(sent);
  expect(one).toMatchObject({ name: "chat claude-x", kind: 3, parentSpanId: above?.spanId });
  expect(attributesOf(one)).toMatchObject({
    "gen_ai.provider.name": "anthropic",
    "gen_ai.request.model": "claude-x",
    "gen_ai.agent.name": "helper",
    "gen_ai.usage.input_tokens": 900,
    "gen_ai.usage.cache_read.input_tokens": 800,
    "sawhorse.model.cost": 0.25,
  });
  // Nobody knows its price: no cost is not the same as nothing to pay.
  expect(Object.keys(attributesOf(free))).not.toContain("sawhorse.model.cost");
  const sums = sent.find(({ path }) => path === "/otel/v1/metrics")!.body;
  const { metrics } = JSON.parse(sums).resourceMetrics[0].scopeMetrics[0];
  const pointsOf = (name: string) =>
    metrics.find((it: { name: string }) => it.name === name)[
      name.endsWith("cost") ? "sum" : "histogram"
    ].dataPoints;
  expect(pointsOf("sawhorse.model.cost")).toMatchObject([{ asDouble: 0.25 }]);
  expect(pointsOf("gen_ai.client.token.usage")).toHaveLength(4);
  expect(pointsOf("gen_ai.client.operation.duration")).toHaveLength(2);
  expect(JSON.stringify(sent)).not.toContain("blue");
});

test("when its maker fails, what it says stays here: it may repeat what was asked", async () => {
  const error = Object.assign(new Error("Too long: my secret is blue"), {
    statusCode: 400,
    [Symbol.for("sawhorse.private")]: true,
  });
  const sent = await sentBy(async () => {
    const fails = () => Promise.reject(error);
    await thoughts.tracePromise(fails, { model: "openai/gpt-x" }).catch(() => {});
    channel("sawhorse:error").publish({ error, where: "helper, call 9" });
  });
  const [one] = spansIn(sent);
  expect(one?.status).toEqual({ code: 2 });
  expect(attributesOf(one)).toMatchObject({ "error.type": "400" });
  expect(sent.some(({ path }) => path.startsWith("/api/7/"))).toBe(true);
  expect(JSON.stringify(sent)).toContain("what the maker of the model said");
  expect(JSON.stringify(sent)).not.toMatch(/secret|Too long/);
});

test("an error arrives with its words, its lines and where it was", async () => {
  const broke = { error: new TypeError("no such cup"), where: "brew, call 3" };
  const sent = await sentBy(async () => channel("sawhorse:error").publish(broke));
  const { path, body } = sent.find((one) => one.path.startsWith("/api/7/envelope/"))!;
  expect(path).toContain("sentry_key=key");
  const event = JSON.parse(body.split("\n")[2] as string);
  expect(event.exception.values[0]).toMatchObject({ type: "TypeError", value: "no such cup" });
  expect(JSON.stringify(event.exception.values[0].stacktrace)).toContain("telemetry.test");
  expect(event).toMatchObject({ transaction: "brew, call 3", environment: "production" });
});

test("what ends the program is sent before it ends, and still ends it", async () => {
  const shop = `{ name: "shop", url: "https://shop.example", pages: () => [] }`;
  const code = `import { telemetry } from "./src/index.ts";
    await telemetry().begin(${shop}); setTimeout(() => { throw new Error("the roof fell in"); });
    setInterval(() => {}, 1000);`;
  const program = spawn(process.execPath, ["--input-type=module", "-e", code], {
    env: process.env,
  });
  const said = text(program.stderr);
  expect(await once(program, "exit")).toEqual([1, null]);
  expect(await said).toContain("the roof fell in");
  expect(came.find(({ path }) => path.startsWith("/api/7"))?.body).toContain("the roof fell in");
});

/** What a page sends, as Chrome does. */
const told = (stack: string, more: object = {}, headers: Record<string, string> = {}) => {
  const body = JSON.stringify({
    name: "TypeError",
    message: "x is not a function",
    path: "/fr/orders/4711",
    ...more,
    stack,
  });
  return new Request("https://shop.example/api/telemetry", {
    method: "POST",
    headers: {
      "sec-fetch-site": "same-origin",
      "content-length": String(body.length),
      "user-agent": "Mozilla/5.0 (X11; Linux) AppleWebKit/537.36 Chrome/143.0.0.0 Safari/537.36",
      ...headers,
    },
    body,
  });
};
const STACK = `TypeError: x is not a function
    at a (https://shop.example/assets/page-1a.js?who=ann:1:20)
    at https://shop.example/assets/react-2b.js:1:5`;
const answered = (...asked: Request[]) =>
  sentOf(async (answer) => {
    for (const one of asked) expect((await answer(one)).status).toBe(204);
  });
async function sentOf(work: (answer: (asked: Request) => Promise<Response>) => Promise<void>) {
  const begun = await telemetry().begin(here);
  await work(begun.answer as (asked: Request) => Promise<Response>);
  await begun.end?.();
  return came
    .filter(({ path }) => path.includes("/envelope/"))
    .map(({ body }) => JSON.parse(body.split("\n")[2]!) as Record<string, any>);
}

test("what breaks in a browser comes with the file and the line somebody wrote", async () => {
  const folder = mkdtempSync(join(tmpdir(), "built-"));
  mkdirSync(join(folder, "maps"));
  // The 20th letter of the one long line was line 3 of the page.
  const map = {
    version: 3,
    sources: ["../../../src/pages/index.tsx"],
    sourcesContent: ["one\ntwo\n  order.pay();\n"],
    names: ["pay"],
    mappings: "mBAEQA",
  };
  writeFileSync(join(folder, "maps/page-1a.js.map"), JSON.stringify(map));
  const program = process.argv[1]!;
  process.argv[1] = join(folder, "server.js");
  const [event] = await answered(told(STACK));
  process.argv[1] = program;
  expect(event).toMatchObject({
    platform: "javascript",
    level: "error",
    transaction: "/orders/:id",
    tags: { project: "shop", browser: "Chrome/143" },
  });
  const { type, value, stacktrace } = event!["exception"].values[0];
  expect([type, value]).toEqual(["TypeError", "x is not a function"]);
  expect(stacktrace.frames).toEqual([
    { function: "?", filename: "/assets/react-2b.js", lineno: 1, colno: 5, in_app: true },
    {
      function: "pay",
      filename: "src/pages/index.tsx",
      lineno: 3,
      colno: 9,
      in_app: true,
      context_line: "  order.pay();",
    },
  ]);
  expect(JSON.stringify(event)).not.toMatch(/4711|ann|Linux/);
});

test("Firefox and Safari write their places another way", async () => {
  const [event] = await answered(told("pay@https://shop.example/assets/page-1a.js:1:20\n"));
  const [frame] = event!["exception"].values[0].stacktrace.frames;
  expect(frame).toMatchObject({ function: "pay", filename: "/assets/page-1a.js", colno: 20 });
});

test("nothing is sent for what isn't ours, and never more than 30 in a minute", async () => {
  const strange = [
    told("at x (chrome-extension://abc/inject.js:1:2)"),
    told(STACK, {}, { "sec-fetch-site": "cross-site" }),
    told(STACK, {}, { "content-length": "20001" }),
    told(STACK, { message: 7 }),
    new Request("https://shop.example/api/telemetry"),
  ];
  expect(await answered(...strange)).toEqual([]);
  const many = Array.from({ length: 40 }, (_, at) => told(STACK, { message: `no ${at}` }));
  expect(await answered(...many)).toHaveLength(30);
});

test("the words of an error don't say who it was, from a browser and from the server", async () => {
  const message =
    "No ann.b+c@mail.example at https://x.example/a?key=s3cret, /invite/abcDefGhiJkl/yes or ./go?token=abc " +
    "for +33 6 12 34 56 78, card 4242424242424242, id dAg6qyBWh3eZ. Cannot open /app/src/soup.json of 12 in 3.35.3";
  const clean =
    "No (mail address) at (address) (address) or ./go?(left out) " +
    "for (number), card (number), id (code). Cannot open /app/src/soup.json of 12 in 3.35.3";
  const [event] = await answered(told(STACK, { message }));
  expect(event!["exception"].values[0].value).toBe(clean);
  came.length = 0;
  const sent = await sentBy(async () =>
    channel("sawhorse:error").publish({
      error: new Error(message, { cause: new Error("ben@mail.example") }),
      where: "brew",
    }),
  );
  const { body } = sent.find(({ path }) => path.includes("/envelope/"))!;
  expect(body).toContain(clean);
  expect(body).not.toMatch(/mail\.example|4242|s3cret/);
});

test("a project can leave the browsers out", async () => {
  expect(telemetry().react).toBe("@sdk-e/sawhorse-telemetry/react");
  const without = telemetry({ browsers: false });
  expect(without.react).toBeUndefined();
  const { answer, end } = await without.begin(here);
  await answer!(told(STACK), async () => ({ who: "guest:1" }));
  await end?.();
  expect(came.filter(({ path }) => path.includes("/envelope/"))).toEqual([]);
});

const everything = async () => {
  await ask("/orders/1");
  channel("sawhorse:error").publish({ error: new Error("no"), where: "here" });
};
test("nothing leaves in development and in tests, nor without an address", async () => {
  expect(await sentBy(everything, { show: () => undefined })).toEqual([]);
  vi.stubEnv("SENTRY_DSN", "");
  vi.stubEnv("OTEL_EXPORTER_OTLP_ENDPOINT", "");
  expect(await sentBy(everything)).toEqual([]);
  expect(await answered(told(STACK))).toEqual([]);
});
