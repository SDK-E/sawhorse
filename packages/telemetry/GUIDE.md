# telemetry

Errors come to where you look, and how long everything took. An add-on for `sawhorse`.

    pnpm add @sdk-e/sawhorse-telemetry

    // sawhorse.config.ts
    export default config({ addOns: [telemetry()] });

    # .env.live: one of them, or both
    SENTRY_DSN=https://key@errors.example/7
    OTEL_EXPORTER_OTLP_ENDPOINT=https://measures.example

- Errors go to Sentry, or to a program that takes the same, such as GlitchTip. Also the one that ends the program, before it ends.
- What breaks in the browser of a visitor comes too, with the file and the line you wrote, the page as `/orders/:id` and the browser. Nothing is loaded from elsewhere: the page tells your server, and that sends it on, at most 30 a minute. Without it: `telemetry({ browsers: false })`.
- Requests and calls go to any service that speaks OpenTelemetry over HTTP, one by one and added up. Spans of your own stand where they happened.
- Each time a model is asked: which one, for which agent, how long, its tokens and its cost in dollars. Where nobody knows the price there is no cost. What was asked and answered is never sent, and of an error of its maker only the kind.
- Never sent: addresses as they were asked, inputs, answers, who it was. From the words of an error go: addresses, mail addresses, and long numbers and codes. The rest of them is passed on, also what somebody typed if the error repeats it.
- In development and in tests nothing leaves.

All of it: `pnpm sawhorse docs telemetry`.
