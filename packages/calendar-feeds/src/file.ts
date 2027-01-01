import { createHash } from "node:crypto";
import { ICalCalendar, ICalCalendarMethod, ICalEventStatus } from "ical-generator";
import type { CalendarFeed, Event } from "./feed.ts";

const HOUR = 3600;

/** The file that a calendar app reads. The same events always make the same file. */
export function icsOf(
  { name, title }: CalendarFeed,
  events: readonly Event[],
  url: string,
): string {
  const { host } = new URL(url);
  const calendar = new ICalCalendar({
    name: title,
    prodId: { company: "Sawhorse", product: "calendar-feeds" },
    method: ICalCalendarMethod.PUBLISH,
    ttl: HOUR,
  });
  for (const { id, created, text, place, page, cancelled, title: summary, ...times } of events)
    calendar.createEvent({
      ...times,
      summary,
      // The same for ever: by it the app knows that something was moved, not added.
      id: `${name}-${id}@${host}`,
      stamp: created,
      description: text ?? null,
      location: place ?? null,
      url: page ? new URL(page, url).href : null,
      status: cancelled ? ICalEventStatus.CANCELLED : null,
    });
  return calendar.toString();
}

/** Calendar apps ask again and again. When nothing is new, they hear only that. */
export function reply(text: string, request: Request, more: Record<string, string>): Response {
  const etag = `"${createHash("sha256").update(text).digest("base64url").slice(0, 27)}"`;
  const headers = { etag, ...more };
  if (request.headers.get("if-none-match")?.replace(/^W\//, "") === etag)
    return new Response(null, { status: 304, headers });
  return new Response(text, {
    headers: { ...headers, "content-type": "text/calendar; charset=utf-8" },
  });
}
