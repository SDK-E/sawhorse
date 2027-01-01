# What goes wrong, and how long it takes

A project writes its errors into its log. With this add-on they also come to where you look: each error with its lines, and how long every page and every action took.

```
pnpm add @sdk-e/sawhorse-telemetry
```

```ts
// sawhorse.config.ts
import { telemetry } from "@sdk-e/sawhorse-telemetry";
import { config } from "sawhorse";

export default config({ addOns: [telemetry()] });
```

Where to is said in `.env.live`. Have one of the two, or both. In development and in tests nothing leaves.

```
SENTRY_DSN=https://key@errors.example/7
OTEL_EXPORTER_OTLP_ENDPOINT=https://measures.example
OTEL_EXPORTER_OTLP_HEADERS=authorization=Bearer abc
```

## Errors

`SENTRY_DSN` is the address that Sentry gives you for a project. Programs that take the same, and that you can run yourself, work too: GlitchTip, Bugsink. `SENTRY_ENVIRONMENT` and `SENTRY_RELEASE` say which copy and which version it was; without the first it is `production`.

Sent is what nobody was meant to read: a mistake in a page, an action or a job, and the one that ends the program. That one is sent before the program stops. What you throw for people to read, `new SawhorseError("not_found", …)`, isn't sent.

## Measures

`OTEL_EXPORTER_OTLP_ENDPOINT` is any service that speaks OpenTelemetry over HTTP: a collector of your own, Jaeger, Grafana, Honeycomb and many others. It gets:

| | |
|---|---|
| a request | `GET /orders/:id`, with how long it took and how it was answered |
| a call | each action, job, listener, workflow and agent, under the call that made it, with how it ended |
| `http.server.request.duration` | the same requests added up, for a chart or an alarm |
| `sawhorse.call.duration` | the same calls added up |

What you measure yourself with `@opentelemetry/api`, and what a library measures, goes the same way and stands where it happened:

```ts
import { trace } from "@opentelemetry/api";

execute: async ({ id }) => {
  const span = trace.getTracer("shop").startSpan("ask the bank");
  const answer = await askTheBank(id);
  span.end();
  return answer;
},
```

The other settings are those of OpenTelemetry: `OTEL_SERVICE_NAME`, and `OTEL_RESOURCE_ATTRIBUTES` for what else should stand with all of it.

## What is never sent

No address as it was asked, only the page it was for: `/orders/:id` and not `/orders/4711`. No input, no answer, no cookie, not who it was. The words of an error are sent as they are: put nothing of a person into them, `throw new Error("no such order")` and not the order.

Errors in people's browsers aren't sent yet.

## For an add-on of your own

All of it comes over Node's own channels, so that another service needs no change in the framework: `sawhorse docs add-ons`, "Listen in".
