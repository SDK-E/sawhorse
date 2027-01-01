import { calendarFeed } from "@sdk-e/sawhorse-calendar-feeds";
import { evening } from "./models/evening.ts";

export const evenings = calendarFeed({
  name: "evenings",
  title: "Evenings at the club",
  of: evening,
  from: "starts",
  to: "ends",
  item: ({ title, place, off }) => ({ title, place, page: "/evenings", cancelled: off }),
});
