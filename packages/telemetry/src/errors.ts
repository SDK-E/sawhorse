import { subscribe, unsubscribe } from "node:diagnostics_channel";
import {
  createStackParser,
  createTransport,
  Scope,
  type BaseTransportOptions,
  type Event,
} from "@sentry/core";
import { nodeStackLineParser, ServerRuntimeClient } from "@sentry/core/server";
import { hearPages } from "./in-browsers.ts";
import { isOfMaker, withoutWho } from "./private.ts";
import type { Here } from "./telemetry.ts";

const SOON = 2000;

const transport = (options: BaseTransportOptions) =>
  createTransport(options, async ({ body }) => {
    const answer = await fetch(options.url, { method: "POST", body: body as BodyInit });
    await answer.body?.cancel();
    const [later, limits] = ["retry-after", "x-sentry-rate-limits"].map((one) =>
      answer.headers.get(one),
    );
    return {
      statusCode: answer.status,
      headers: { "retry-after": later ?? null, "x-sentry-rate-limits": limits ?? null },
    };
  });

/** Sends every error nobody was meant to read, and the one that ends the program. Gives back how to stop, and what answers the pages that tell of theirs. */
export function sendErrors(dsn: string, here: Here) {
  const { name, url } = here;
  const { SENTRY_ENVIRONMENT: environment = "production", SENTRY_RELEASE: release } = process.env;
  const client = new ServerRuntimeClient({
    dsn,
    environment,
    release,
    integrations: [],
    platform: "node",
    runtime: { name: "node", version: process.version },
    serverName: new URL(url).host,
    stackParser: createStackParser(nodeStackLineParser()),
    transport,
  });
  client.init();
  const scopeOf = (more: Event, ofMaker = false) => {
    const scope = new Scope();
    scope.setTag("project", name);
    scope.addEventProcessor((event) => ({ ...withoutWho(event, ofMaker), ...more }));
    return scope;
  };
  const send = (error: unknown, where: string) =>
    client.captureException(error, {}, scopeOf({ transaction: where }, isOfMaker(error)));
  const hear = (told: unknown) => {
    const { error, where } = told as { error: unknown; where: string };
    send(error, where);
  };
  /** Nobody caught it, so the program ends as it always does, only a moment later. */
  const last = (error: unknown) => {
    console.error(error);
    send(error, "the program ended");
    void Promise.resolve(client.flush(SOON)).finally(() => process.exit(1));
  };
  subscribe("sawhorse:error", hear);
  process.once("uncaughtException", last);
  const end = () => {
    unsubscribe("sawhorse:error", hear);
    process.off("uncaughtException", last);
    return Promise.resolve(client.close(SOON));
  };
  const ofPage = scopeOf({ platform: "javascript", contexts: {} });
  return { end, answer: hearPages(here, (event) => void client.captureEvent(event, {}, ofPage)) };
}
