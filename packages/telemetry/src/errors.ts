import { subscribe, unsubscribe } from "node:diagnostics_channel";
import { createStackParser, createTransport, Scope } from "@sentry/core";
import { nodeStackLineParser, ServerRuntimeClient } from "@sentry/core/server";
import type { Here } from "./telemetry.ts";

const SOON = 2000;

/** Sends every error nobody was meant to read, and the one that ends the program. Gives back how to stop. */
export function sendErrors(dsn: string, { name, url }: Here): () => Promise<unknown> {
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
    transport: (options) =>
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
      }),
  });
  client.init();
  const send = (error: unknown, where: string) => {
    const scope = new Scope();
    scope.setTag("project", name);
    scope.addEventProcessor((event) => ({ ...event, transaction: where }));
    client.captureException(error, {}, scope);
  };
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
  return () => {
    unsubscribe("sawhorse:error", hear);
    process.off("uncaughtException", last);
    return Promise.resolve(client.close(SOON));
  };
}
