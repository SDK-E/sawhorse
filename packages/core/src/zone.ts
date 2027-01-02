let usual = "UTC";
/** The time zone the project lives in, for jobs, reminders and sums by day that name no other. */
export const usualZone = (): string => usual;
/** Words that are no zone are an error that says so. */
export const livesIn = (zone = "UTC"): string =>
  (usual = new Intl.DateTimeFormat("en", { timeZone: zone }).resolvedOptions().timeZone);
