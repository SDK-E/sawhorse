import { Section, Table, ThemeProvider } from "@sdk-e/sawhorse-screens";
import { FieldKinds, useList, VisitContext } from "@sdk-e/sawhorse-screens/live";
import { useContext, type ReactNode } from "react";
import { renderToString } from "react-dom/server";
import { expect, test } from "vitest";

const field = (name: string, type: string, more = {}) => ({ name, label: name, type, ...more });
const member = {
  name: "member",
  title: "Members",
  fields: [
    field("name", "text"),
    field("born", "date"),
    field("kind", "choice", { options: ["full", "half-price"] }),
    field("photo", "image"),
  ],
  list: (async () => []) as (options?: object) => Promise<{ id: string }[]>,
};
/** Draws it as a server does. */
const Drawn = ({ children }: { children: ReactNode }) => (
  <VisitContext value={{ ...useContext(VisitContext), known: () => [] }}>
    <ThemeProvider locale="en">{children}</ThemeProvider>
  </VisitContext>
);
const draw = (part: ReactNode): string =>
  renderToString(<Drawn>{part}</Drawn>).replace(/<style.*?<\/style>/gs, "");
const count = (text: string, one: RegExp) => text.match(one)?.length ?? 0;

interface MembersProps {
  limit?: number;
  order?: string;
  where?: object;
  filters?: string[];
}
const Members = ({ filters, ...options }: MembersProps) => (
  <Table of={useList(member, options)} {...(filters && { filters })} />
);

test("a press on the head of a column sorts the list, where its values have an order", () => {
  const html = draw(<Members order="-born" />);
  expect(count(html, /aria-sort=/g)).toBe(3); // a picture has no order
  expect(html).toContain('aria-sort="descending"');
  expect(count(draw(<Members limit={Infinity} />), /aria-sort=/g)).toBe(3);
});

test("rows of your own, and the first five of a list, stay in their order", () => {
  expect(draw(<Members limit={5} />)).not.toContain("aria-sort=");
  const own = draw(<Table rows={[{ id: "1", a: 2 }]} columns={["a"]} />);
  expect(own).not.toContain("aria-sort=");
});

test("filters stand above a table, but not for what the page has decided", () => {
  const filters = ["name", "kind"];
  expect(draw(<Members filters={filters} />)).toContain(">All<");
  const decided = draw(<Members filters={filters} where={{ kind: "full" }} />);
  expect(decided).toContain('type="search"');
  expect(decided).not.toContain(">All<");
});

test("more than four fields leave only the text above the table, and a button for the others", () => {
  const html = draw(<Members filters={["name", "born", "kind", "photo"]} />);
  expect(html).toContain('type="search"');
  expect(html).toContain("Filter</button>");
  expect(html).not.toContain(">All<");
});

const show = ({ value }: { value: unknown }) => <a href={`/ideas/${String(value)}`}>Idea</a>;

test("a project's own part for links gets the number of the record, and without one its name stands there", () => {
  const vote = { name: "vote", fields: [field("idea", "link", { link: "idea" })] };
  const rows = [{ id: "1", idea: "i7", names: { idea: "A longer table" } }];
  const table = <Table label="Votes" of={{ of: vote, rows }} />;
  expect(draw(table)).toContain("A longer table");
  const own = draw(<FieldKinds value={{ link: { show } }}>{table}</FieldKinds>);
  expect(own).toContain("/ideas/i7");
});

const remove = { name: "remove-member", fields: [field("id", "text")] };
test("a table with something for many has a tick before each row, and one for all", () => {
  const rows = [{ id: "1", name: "Ada" }];
  const html = draw(<Table label="Members" rows={rows} columns={["name"]} forMany={[remove]} />);
  expect(count(html, /type="checkbox"/g)).toBe(2);
  expect(html).not.toContain("chosen"); // nobody ticked one
});

test("text stands at the start, numbers and amounts at the end, and the heading where its column does", () => {
  const rows = [{ id: "1", name: "Ada", town: "Rome", owes: 12.5, paid: "€3" }];
  const columns = ["name", "town", "owes", { id: "paid", label: "Paid", end: true }] as const;
  const html = draw(<Table rows={rows} columns={columns} actions={[remove]} />);
  const cells = html.match(/<(th|td)\b[^>]*>/g)!.map((one) => one.includes("s-far"));
  // The head, then the row: name, town, what is owed, what was paid, the buttons.
  expect(cells).toEqual([false, false, true, true, false, false, false, true, true, true]);
});

test("a table is called like its model, and has no second heading inside a section", () => {
  expect(draw(<Members />)).toMatch(/<h2[^>]*>Members/);
  const inside = draw(
    <Section title="Who comes">
      <Members />
    </Section>,
  );
  expect(count(inside, /<h2/g)).toBe(1);
  expect(inside).toContain('aria-label="Members"');
});
