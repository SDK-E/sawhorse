import type { ReactNode } from "react";
import { renderToString } from "react-dom/server";
import { ThemeProvider } from "sawhorse/react";
import { expect, test } from "vitest";
import { Chart, Total } from "../src/react.tsx";

const of = {
  name: "sale",
  title: "Sales",
  fields: [
    { name: "on", label: "Day", type: "date" },
    { name: "price", label: "Price", type: "money", currency: "currency" },
    { name: "kind", label: "Kind", type: "choice", options: ["ticket", "book"] },
    { name: "currency", label: "Currency", type: "choice", options: ["EUR", "CHF"] },
  ],
};
const given = { of, loading: false, error: undefined };
const draw = (page: ReactNode): string => renderToString(<ThemeProvider>{page}</ThemeProvider>);
/** What a reader gets who sees no picture: the words in the order they stand in. */
const wordsOf = (drawn: string): string =>
  drawn
    .replace(/<style.*?<\/style>/gs, "")
    .replace(/<[^>]+>/g, "|")
    .replace(/\|+/g, "|");

test("is drawn with the page: a title, the months, and every kind with its name", () => {
  const groups = [
    { on: "2026-12", kind: "ticket", count: 3 },
    { on: "2027-02", kind: "book", count: 1 },
  ];
  const drawn = wordsOf(
    draw(<Chart of={{ ...given, by: ["on:month", "kind"], sum: [], groups }} />),
  );
  expect(drawn).toContain("|Sales|As a table|Ticket|Book|0|1|2|3|");
  expect(drawn).toContain("|Dec|2026|Jan|2027|Feb|");
});

test("amounts in two currencies are two charts and two sums", () => {
  const groups = [
    { kind: "book", currency: "EUR", count: 1, price: 12 },
    { kind: "book", currency: "CHF", count: 1, price: 7.5 },
    { kind: "ticket", currency: "CHF", count: 1, price: 2 },
  ];
  const sums = { ...given, by: ["kind", "currency"], sum: ["price"], groups };
  const drawn = wordsOf(draw(<Chart of={sums} />)).replaceAll("\u00a0", " ");
  expect(drawn).toBe(
    "|Price|As a table|Book|CHF 7.50|Ticket|CHF 2.00|Price|As a table|Book|€12.00|",
  );
  const total = wordsOf(draw(<Total of={sums} />)).replaceAll("\u00a0", " ");
  expect(total).toBe("|Price|CHF 9.50|€12.00|");
});

test("says when there is nothing, and why it was refused", () => {
  const nothing = { ...given, by: ["kind"], sum: [], groups: [] };
  expect(draw(<Chart of={nothing} />)).toContain("Nothing here yet");
  const error = new Error("You may not see this.");
  expect(draw(<Chart of={{ ...nothing, error }} />)).toContain("You may not see this.");
  expect(wordsOf(draw(<Total of={{ ...nothing, by: [] }} title="Sold" />))).toBe("|Sold|0|");
});

test("numbers that aren't records are drawn too", () => {
  const visits = {
    of: { name: "visits" },
    by: ["day:day"],
    sum: ["visits"],
    groups: [{ day: "2027-01-01", visits: 340 }],
  };
  expect(wordsOf(draw(<Chart of={visits} />))).toContain(
    "|visits|As a table|0|100|200|300|400|Jan 1|",
  );
});
