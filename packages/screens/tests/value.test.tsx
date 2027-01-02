import { AppShell, Page, ThemeProvider } from "@sdk-e/sawhorse-screens";
import { Approval, FieldKinds, Value, type FieldProps } from "@sdk-e/sawhorse-screens/live";
import { renderToString } from "react-dom/server";
import { expect, test } from "vitest";

const Star = ({ value }: Pick<FieldProps, "value">) => <i>{String(value)} stars</i>;
const draw = (part: React.ReactNode): string =>
  renderToString(
    <ThemeProvider locale="en">
      <FieldKinds value={{ stars: { show: Star } }}>{part}</FieldKinds>
    </ThemeProvider>,
  );

test("a value is written as people read it, or by the project's own part", () => {
  const field = { name: "due", label: "Due", type: "date" };
  expect(draw(<Value field={field} value="2027-01-04" />)).toContain("January 4, 2027");
  expect(draw(<Value field={{ ...field, type: "stars" }} value={4} />)).toContain("stars</i>");
});

test("a server writes an hour as no place's own, so that the browser finds the page as it was drawn", () => {
  const before = process.env["TZ"];
  process.env["TZ"] = "Asia/Tokyo";
  const field = { name: "at", label: "At", type: "time" };
  expect(draw(<Value field={field} value="2027-01-04T10:15:00Z" />)).toContain("10:15");
  process.env["TZ"] = before;
});

test("what waits for a yes shows what it was given in the same way", () => {
  const call = { parent: null, who: "ana", output: null, trouble: null, at: "", ended: null };
  const question = { ...call, id: "7", name: "rate:ask", input: { taste: 5 }, status: "waiting" };
  const tools = { rate: { fields: [{ name: "taste", label: "Its taste", type: "stars" }] } };
  const drawn = draw(
    <Approval question={question as never} tools={tools} onAnswer={async () => {}} />,
  );
  expect(drawn).toContain("Its taste");
  expect(drawn).toContain("stars</i>");
});

test("a menu around a page needs nothing around itself", () => {
  const items = [{ label: "Tools", href: "/", count: 3 }];
  const drawn = renderToString(
    <AppShell name="Shed" logo={<img src="/saw.svg" alt="" />} items={items}>
      <Page title="All">One</Page>
    </AppShell>,
  );
  expect(drawn).toContain("Tools");
  // Once above the page for phones, once in the menu. Styles hide one of them.
  expect(drawn.match(/<b class="s-name"><img src="\/saw.svg" alt=""\/>Shed<\/b>/g)).toHaveLength(2);
});
