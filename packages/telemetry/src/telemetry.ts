import type { AddOn } from "sawhorse";

export type Here = Parameters<AddOn["begin"]>[0];

const silent = () => new Response(null, { status: 204 });

/**
 * Errors go to Sentry, or to a program like it, when `SENTRY_DSN` says where. How long everything takes goes to
 * any service that speaks OpenTelemetry, when `OTEL_EXPORTER_OTLP_ENDPOINT` says where. Never in development.
 * `browsers: false` leaves out what breaks in the browser of a visitor.
 */
export const telemetry = ({ browsers = true }: { browsers?: boolean } = {}): AddOn => ({
  name: "telemetry",
  ...(browsers && { react: "@sdk-e/sawhorse-telemetry/react" }),
  begin: async (here) => {
    if (here.show) return { answer: silent }; // in development and in tests
    const { SENTRY_DSN: dsn, OTEL_EXPORTER_OTLP_ENDPOINT: collector } = process.env;
    // Only what is asked for is loaded.
    const errors = dsn && (await import("./errors.ts")).sendErrors(dsn, here);
    const end = collector && (await import("./measures.ts")).sendMeasures(here);
    return {
      answer: errors && browsers ? errors.answer : silent,
      end: () => Promise.all([errors && errors.end(), end && end()]),
    };
  },
});
