import type { AddOn } from "sawhorse";

export type Here = Parameters<AddOn["begin"]>[0];

/**
 * Errors go to Sentry, or to a program like it, when `SENTRY_DSN` says where. How long everything takes goes to
 * any service that speaks OpenTelemetry, when `OTEL_EXPORTER_OTLP_ENDPOINT` says where. Never in development.
 */
export const telemetry = (): AddOn => ({
  name: "telemetry",
  begin: async (here) => {
    if (here.show) return {}; // in development and in tests
    const { SENTRY_DSN: dsn, OTEL_EXPORTER_OTLP_ENDPOINT: collector } = process.env;
    // Only what is asked for is loaded.
    const ends = [
      dsn && (await import("./errors.ts")).sendErrors(dsn, here),
      collector && (await import("./measures.ts")).sendMeasures(here),
    ];
    return { end: () => Promise.all(ends.map((end) => end && end())) };
  },
});
