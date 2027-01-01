import { field, model, type Model, type z } from "sawhorse";

const ofKey: { calendar: z.ZodString; key: z.ZodString } = {
  calendar: field.text(),
  /** The part of the address that nobody can guess. */
  key: field.text(),
};
/** The address of one person for one calendar. Nobody reads it but this package. */
export const calendarKey: Model<typeof ofKey> = model({
  name: "calendar-key",
  description: "The secret address somebody's calendar app reads from",
  fields: ofKey,
  unique: [["calendar", "owner"], "key"],
  read: [],
  write: [],
});
