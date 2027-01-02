import { SawhorseError } from "./error.ts";

let usual = "UTC";
/** The time zone the project lives in, for jobs, reminders and sums by day that name no other. */
export const usualZone = (): string => usual;
/** The zone, or an error for words that are none. Temporal knows them all; `Intl` would load 7 MB for it at every start. */
export function mustBeZone(zone: string): string {
  try {
    return Temporal.Now.zonedDateTimeISO(zone).timeZoneId;
  } catch {
    throw new SawhorseError(
      "invalid_input",
      `There is no time zone ${zone}. Write "Europe/Paris" or "UTC".`,
    );
  }
}
export const livesIn = (zone = "UTC"): string => (usual = mustBeZone(zone));
