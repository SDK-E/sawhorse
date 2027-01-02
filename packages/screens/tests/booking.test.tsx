import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import { BookingCalendar, type BookingCalendarProps } from "../examples/booking-calendar.tsx";

const nothing = (): void => undefined;
const shown = (more: Partial<BookingCalendarProps>): string[] => {
  const page = renderToStaticMarkup(
    <BookingCalendar
      day="2027-03-28"
      onDay={nothing}
      onFree={nothing}
      onBooked={nothing}
      now="2027-03-27T12:00:00Z"
      hours={{ week: { 6: ["09:00-12:00"], 7: ["09:00-12:00"] }, zone: "Europe/Paris" }}
      places={[{ id: "a", title: "Attic", booked: [] }]}
      {...more}
    />,
  );
  const labels = [...page.matchAll(/<button type="button" class="(?:free|taken)".*?>/g)];
  return labels.map(([one]) => /aria-label="([^"]*)"/.exec(one)![1]!.replaceAll("\u202f", " "));
};

test("the free hours are those of the place, also on the day its clocks change", () => {
  const day = "Attic, Sunday, March 28, 2027";
  expect(shown({})).toEqual([
    `${day}, 9:00 AM, free`,
    `${day}, 10:00 AM, free`,
    `${day}, 11:00 AM, free`,
  ]);
});

test("what is taken stands between them, and only one with an id can be pressed", () => {
  const one = { from: "2027-03-28T08:00:00Z", to: "2027-03-28T09:00:00Z", title: "Choir" };
  const places = (id?: string) => [
    { id: "a", title: "Attic", booked: [{ ...one, ...(id && { id }) }] },
  ];
  expect(shown({ places: places("7") })[1]).toBe("Choir, 10:00 AM – 11:00 AM");
  expect(shown({ places: places() })).toHaveLength(2);
});
