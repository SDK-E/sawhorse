import { AsyncLocalStorage } from "node:async_hooks";
import { tracingChannel } from "node:diagnostics_channel";
import {
  context,
  metrics,
  ROOT_CONTEXT,
  SpanKind,
  SpanStatusCode,
  trace,
  type Attributes,
  type Context,
  type ContextManager,
  type Span,
  type SpanContext,
} from "@opentelemetry/api";
import { OTLPMetricExporter } from "@opentelemetry/exporter-metrics-otlp-http";
import { OTLPTraceExporter } from "@opentelemetry/exporter-trace-otlp-http";
import { defaultResource, resourceFromAttributes } from "@opentelemetry/resources";
import { MeterProvider, PeriodicExportingMetricReader } from "@opentelemetry/sdk-metrics";
import { BatchSpanProcessor, TracerProvider } from "@opentelemetry/sdk-trace";
import { routesOf } from "./routes.ts";
import type { Here } from "./telemetry.ts";
import { thoughtsOf } from "./thoughts.ts";

interface Asked {
  method: string;
  path: string;
  status: number;
}
interface Performed {
  id: string;
  parent: string | null;
  name: string;
  kind?: string;
  tries: number;
  how?: string;
  error?: unknown;
}
type Ended = { attributes: Attributes; failed: boolean; only?: Attributes };
/** What begins, and what is known of it at the end. `only` is for the one span: added up it would make a row for each number. */
export interface Kind<Told> {
  channel: string;
  measure: string;
  begin: (told: Told) => { name: string; kind: SpanKind; within: Context; attributes: Attributes };
  end: (told: Told, about: Attributes) => Ended;
  began?: (told: Told, span: SpanContext) => void;
}

/** What is under way. Node keeps it for each road by itself, and hands it on to all that happens there. */
const ways = new AsyncLocalStorage<Context>();
export const manager: ContextManager = {
  active: () => ways.getStore() ?? ROOT_CONTEXT,
  with: (way, work, self, ...given) => ways.run(way, () => work.apply(self as never, given)),
  bind: (way, work) =>
    typeof work === "function"
      ? (((...given: unknown[]) => ways.run(way, () => work(...given))) as typeof work)
      : work,
  enable: () => manager,
  disable: () => manager,
};

/** Calls that may still make others, the newest last. */
const KEPT = 10_000;

/** Sends how long requests and calls take, one by one and added up. Gives back how to stop. */
export function sendMeasures({ name, url, pages }: Here): () => Promise<unknown> {
  const resource = defaultResource().merge(
    resourceFromAttributes({ "service.name": process.env["OTEL_SERVICE_NAME"] ?? name }),
  );
  const spans = new TracerProvider({
    resource,
    spanProcessors: [new BatchSpanProcessor({ exporter: new OTLPTraceExporter() })],
  });
  const readers = [new PeriodicExportingMetricReader({ exporter: new OTLPMetricExporter() })];
  const sums = new MeterProvider({ resource, readers });
  // What a project or a library measures by itself goes the same way.
  context.setGlobalContextManager(manager);
  trace.setGlobalTracerProvider(spans);
  metrics.setGlobalMeterProvider(sums);
  const stops = [
    listen(requestsOf(pages, new URL(url).protocol.slice(0, -1)), spans, sums),
    listen(callsOf(), spans, sums),
    listen(thoughtsOf(sums), spans, sums),
  ];
  return async () => {
    for (const stop of stops) stop();
    for (const one of [context, trace, metrics]) one.disable();
    await Promise.allSettled([spans.shutdown(), sums.shutdown()]);
  };
}

const requestsOf = (pages: Here["pages"], scheme: string): Kind<Asked> => {
  const routed = routesOf({ pages });
  return {
    channel: "sawhorse:request",
    measure: "http.server.request.duration",
    begin: ({ method, path }) => {
      const route = routed(path);
      const attributes = {
        "http.request.method": method,
        "http.route": route,
        "url.scheme": scheme,
      };
      return {
        name: `${method} ${route}`,
        kind: SpanKind.SERVER,
        within: manager.active(),
        attributes,
      };
    },
    end: ({ status }) => ({
      attributes: { "http.response.status_code": status },
      failed: status >= 500,
    }),
  };
};

const callsOf = (): Kind<Performed> => {
  const known = new Map<string, SpanContext>();
  return {
    channel: "sawhorse:call",
    measure: "sawhorse.call.duration",
    begin: ({ name, kind = "", parent }) => {
      const above = parent === null ? undefined : known.get(parent);
      const within = above ? trace.setSpanContext(ROOT_CONTEXT, above) : ROOT_CONTEXT;
      const attributes = { "sawhorse.name": name, "sawhorse.kind": kind };
      return { name, kind: SpanKind.INTERNAL, within, attributes };
    },
    began: ({ id }, span) => {
      known.set(id, span);
      if (known.size > KEPT) known.delete(known.keys().next().value as string);
    },
    end: ({ how = "waiting" }) => ({
      attributes: { "sawhorse.outcome": how },
      failed: how === "failed",
    }),
  };
};

function listen<Told extends object>(
  { channel, measure, begin, began, end }: Kind<Told>,
  spans: TracerProvider,
  sums: MeterProvider,
): () => void {
  const tracer = spans.getTracer("sawhorse");
  const lasted = sums.getMeter("sawhorse").createHistogram(measure, {
    unit: "s",
    advice: {
      explicitBucketBoundaries: [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10, 60],
    },
  });
  const open = new WeakMap<object, { span: Span; at: number; attributes: Attributes }>();
  const heard = tracingChannel<Told>(channel);
  const starts = (told: Told): Context => {
    const { name, kind, within, attributes } = begin(told);
    const span = tracer.startSpan(name, { kind, attributes }, within);
    open.set(told, { span, attributes, at: performance.now() });
    began?.(told, span.spanContext());
    return trace.setSpan(within, span);
  };
  const ears = {
    asyncEnd: (told: Told) => {
      const one = open.get(told);
      if (!one) return;
      const { attributes, failed, only } = end(told, one.attributes);
      one.span.setAttributes({ ...attributes, ...only });
      if (failed) one.span.setStatus({ code: SpanStatusCode.ERROR });
      one.span.end();
      lasted.record((performance.now() - one.at) / 1000, { ...one.attributes, ...attributes });
    },
  };
  heard.start.bindStore(ways as never, starts as never);
  heard.subscribe(ears as never);
  return () => {
    heard.start.unbindStore(ways as never);
    heard.unsubscribe(ears as never);
  };
}
