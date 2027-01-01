import { channel, tracingChannel } from "node:diagnostics_channel";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { text } from "node:stream/consumers";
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

const everything = async () => {
  await ask("/orders/1");
  channel("sawhorse:error").publish({ error: new Error("no"), where: "here" });
};
test("nothing leaves in development and in tests, nor without an address", async () => {
  expect(await sentBy(everything, { show: () => undefined })).toEqual([]);
  vi.stubEnv("SENTRY_DSN", "");
  vi.stubEnv("OTEL_EXPORTER_OTLP_ENDPOINT", "");
  expect(await sentBy(everything)).toEqual([]);
});
