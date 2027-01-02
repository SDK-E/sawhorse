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

What breaks in the browser of a visitor comes too, with the page it was on and the line that somebody wrote, and not the one of the script that `sawhorse build` made of it. For that, `dist/maps` stands beside the built program. No address leads there: a visitor sees only the made script. At most 30 errors a minute are passed on, so that one broken page can't flood the place where you look. To leave browsers out:

```ts
export default config({ addOns: [telemetry({ browsers: false })] });
```

## Measures

`OTEL_EXPORTER_OTLP_ENDPOINT` is any service that speaks OpenTelemetry over HTTP: a collector of your own, Jaeger, Grafana, Honeycomb and many others. It gets:

| | |
|---|---|
| a request | `GET /orders/:id`, with how long it took and how it was answered |
| a call | each action, job, listener, workflow and agent, under the call that made it, with how it ended |
| a model that was asked | `chat claude-sonnet-5-6`, under the step of its agent: how long it took, the tokens it read and wrote, how many of them its maker had kept, and what it cost in dollars |
| `http.server.request.duration` | the same requests added up, for a chart or an alarm |
| `sawhorse.call.duration` | the same calls added up |
| `gen_ai.client.operation.duration`, `gen_ai.client.token.usage` | models added up, by model and by agent. Tokens stand apart as `input` and `output` |
| `sawhorse.model.cost` | dollars added up, by model and by agent: for an alarm before the bill comes |

The cost is the number a [budget](agents.md#what-it-may-cost) counts with. Where nobody knows the price of a model there is none, which isn't the same as zero: say it in `prices` of the configuration. What was asked and what was answered is never sent. Of an error of its maker only the kind goes out, such as `429`, because its words may repeat what was asked.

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

No address as it was asked, only the page it was for: `/orders/:id` and not `/orders/4711`. No input, no answer, no cookie, not who it was. 
From the words of an error are taken, before they leave: addresses of pages, mail addresses, and long numbers and codes, such as the one of a card or a key. The rest of the words is passed on. If an error repeats what somebody typed, a name for example, that leaves with it. So put nothing of a person into the words of an error: `throw new Error("no such order")`, and not the order.

Before `SENTRY_DSN` says where to, nothing is sent, and a browser's message to the project is thrown away.

## For an add-on of your own

All of it comes over Node's own channels, so that another service needs no change in the framework: `sawhorse docs add-ons`, "Listen in".
