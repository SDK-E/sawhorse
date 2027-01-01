# telemetry

Errors come to where you look, and how long everything took. An add-on for `sawhorse`.

    pnpm add @sdk-e/sawhorse-telemetry

    // sawhorse.config.ts
    export default config({ addOns: [telemetry()] });

    # .env.live: one of them, or both
    SENTRY_DSN=https://key@errors.example/7
    OTEL_EXPORTER_OTLP_ENDPOINT=https://measures.example

- Errors go to Sentry, or to a program that takes the same, such as GlitchTip. Also the one that ends the program, before it ends.
- Requests and calls go to any service that speaks OpenTelemetry over HTTP, one by one and added up. Spans of your own stand where they happened.
- Never sent: addresses as they were asked, inputs, answers, who it was. The words of an error are sent as they are.
- In development and in tests nothing leaves.

All of it: `pnpm sawhorse docs telemetry`.
