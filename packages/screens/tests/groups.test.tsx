import { useGroups, VisitContext } from "@sdk-e/sawhorse-screens/live";
import { useContext } from "react";
import { renderToString } from "react-dom/server";
import { expect, test } from "vitest";

const sale = {
  name: "sale",
  fields: [
    { name: "on", label: "On", type: "date" },
    { name: "at", label: "At", type: "time" },
  ],
  groups: async (options: object): Promise<{ count: number }[]> => [{ count: Number(!options) }],
};
const Sums = ({ of = "on:month" }: { of?: string }) => {
  const { groups, loading, by, sum } = useGroups(sale, { by: of, sum: ["price"] });
  return <p>{loading ? "…" : `${groups.length} by ${by.join()}, ${sum.join()}`}</p>;
};

const Spread = () => useGroups(sale, { spread: "price" }).spread;

test("sums are there when the page is drawn, and say what they are of", () => {
  const asked: string[] = [];
  const known = (address: string) => (asked.push(address), [{ count: 1 }, { count: 2 }]);
  function Page() {
    return (
      <VisitContext value={{ ...useContext(VisitContext), known }}>
        <Sums />
      </VisitContext>
    );
  }
  expect(renderToString(<Page />)).toBe("<p>2 by on:month, price</p>");
  const options = encodeURIComponent('{"names":true,"by":["on:month"],"sum":["price"]}');
  expect(asked).toEqual([`/api/models/sale/groups?options=${options}`]);
  // A moment is in another month elsewhere: it is asked with the clock of who looks. A server has that of UTC.
  asked.length = 0;
  const visit = { path: "/", search: "", language: "en", known, leads: String, say: String };
  renderToString(
    <VisitContext value={visit}>
      <Sums of="at:month" />
    </VisitContext>,
  );
  expect(decodeURIComponent(asked[0]!)).toContain('"zone":"UTC"');
  // A project that says where it lives is drawn by its own clock.
  asked.length = 0;
  renderToString(
    <VisitContext value={{ ...visit, zone: "Europe/Paris" }}>
      <Sums of="at:month" />
    </VisitContext>,
  );
  expect(decodeURIComponent(asked[0]!)).toContain('"zone":"Europe/Paris"');
  expect(renderToString(<Sums />)).toBe("<p>…</p>");
  expect(renderToString(<Spread />)).toBe("price");
});
