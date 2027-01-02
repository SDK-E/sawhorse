import { SpanKind, type Attributes } from "@opentelemetry/api";
import type { MeterProvider } from "@opentelemetry/sdk-metrics";
import { manager, type Kind } from "./measures.ts";

/** One call of a model, as `@sdk-e/sawhorse-agents` tells it. */
interface Thought {
  /** `maker/model` */
  model: string;
  agent?: string;
  read?: number;
  written?: number;
  /** Of what was read: what the maker had kept, and what it keeps from now on. */
  again?: number;
  kept?: number;
  /** In dollars. Nobody may know it. */
  cost?: number;
  error?: unknown;
}

const known = (all: Record<string, string | number | undefined>): Attributes =>
  Object.fromEntries(Object.entries(all).filter(([, value]) => value !== undefined));
/** What went wrong, in a word: `429`, `AI_APICallError`. What the maker said may repeat what was asked. */
const kindOf = (error: unknown): string =>
  String((error as { statusCode?: number })?.statusCode ?? (error as Error)?.name ?? "error");

/** Names and units are those of OpenTelemetry for models. Only the cost is ours: it has none. */
export function thoughtsOf(sums: MeterProvider): Kind<Thought> {
  const meter = sums.getMeter("sawhorse");
  const tokens = meter.createHistogram("gen_ai.client.token.usage", {
    unit: "{token}",
    advice: { explicitBucketBoundaries: Array.from({ length: 14 }, (_, i) => 4 ** i) },
  });
  const dollars = meter.createCounter("sawhorse.model.cost", { unit: "{USD}" });
  return {
    channel: "sawhorse:thought",
    measure: "gen_ai.client.operation.duration",
    begin: ({ model, agent }) => {
      const [, maker, name = model] = /^(.+?)\/(.+)$/.exec(model) ?? [];
      const attributes = known({
        "gen_ai.operation.name": "chat",
        "gen_ai.provider.name": maker,
        "gen_ai.request.model": name,
        "gen_ai.agent.name": agent,
      });
      return { name: `chat ${name}`, kind: SpanKind.CLIENT, within: manager.active(), attributes };
    },
    end: ({ read, written, again, kept, cost, error }, about) => {
      for (const [type, many] of Object.entries({ input: read, output: written }))
        if (many !== undefined) tokens.record(many, { ...about, "gen_ai.token.type": type });
      if (cost !== undefined) dollars.add(cost, about);
      return {
        failed: error !== undefined,
        attributes: error === undefined ? {} : { "error.type": kindOf(error) },
        only: known({
          "gen_ai.usage.input_tokens": read,
          "gen_ai.usage.output_tokens": written,
          "gen_ai.usage.cache_read.input_tokens": again,
          "gen_ai.usage.cache_creation.input_tokens": kept,
          "sawhorse.model.cost": cost,
        }),
      };
    },
  };
}
