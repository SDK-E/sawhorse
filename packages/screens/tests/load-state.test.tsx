import { EmptyState, SortableList, ThemeProvider, ListItem } from "@sdk-e/sawhorse-screens";
import { LoadState, useList, useSearchParam, VisitContext } from "@sdk-e/sawhorse-screens/live";
import { useContext, type ReactNode } from "react";
import { renderToString } from "react-dom/server";
import { expect, test } from "vitest";
import { moveTo } from "../src/sortable.tsx";

let missed = 0;
interface DrawnProps {
  search?: string;
  known?: (address: string) => unknown;
  children: ReactNode;
}
const Drawn = ({ search = "", known = () => undefined, children }: DrawnProps) => (
  <VisitContext value={{ ...useContext(VisitContext), search, known, miss: () => void missed++ }}>
    <ThemeProvider locale="en">{children}</ThemeProvider>
  </VisitContext>
);
const draw = (children: ReactNode, more: Omit<DrawnProps, "children"> = {}): string =>
  renderToString(<Drawn {...more}>{children}</Drawn>).replace(/<style.*?<\/style>/gs, "");

const list = { rows: [] as { id: string; name: string }[], loading: false, error: undefined };
const names = (rows: readonly { name: string }[]) => rows.map(({ name }) => name).join(" and ");

const one = (of: { name: string } | null | undefined) =>
  draw(
    <LoadState of={of} title="Your order">
      {({ name }) => <p>{name}</p>}
    </LoadState>,
  );
test("what is asked for is drawn once it is here, and until then words stand in its place", () => {
  expect(one(undefined)).toContain('data-loading="true"');
  expect(one({ name: "Oak table" })).toContain("<p>Oak table</p>");
  missed = 0;
  expect(one(null)).toContain("There is nothing at this address.");
  expect(missed).toBe(1); // the server says 404
});

test("around a whole page it brings the look itself", () => {
  const html = renderToString(<LoadState of={undefined}>{() => "here"}</LoadState>);
  expect(html).toContain('class="s-theme"');
  expect(html).toContain("Loading");
});

test("a list that is empty, on its way or refused says which of them it is", () => {
  const many = (of: typeof list | (Omit<typeof list, "error"> & { error: Error })) =>
    draw(<LoadState of={{ ...of, reload: () => {} }}>{names}</LoadState>);
  expect(many(list)).toContain("Nothing here yet.");
  expect(many({ ...list, loading: true })).toContain("Loading");
  const broken = many({ ...list, error: new Error("No network.") });
  expect(broken).toContain("No network.");
  expect(broken).toContain("Try again");
  const rows = [
    { id: "1", name: "Ada" },
    { id: "2", name: "Bob" },
  ];
  expect(many({ ...list, rows, loading: true })).toContain("Ada and Bob");
  const own = <EmptyState title="Invite the first one." />;
  const invited = draw(
    <LoadState of={list} empty={own}>
      {names}
    </LoadState>,
  );
  expect(invited).toContain("Invite the first one.");
});

const Address = () => {
  const [town] = useSearchParam("town", "Lyon");
  const [page] = useSearchParam("page", 1);
  const [isOpen] = useSearchParam("open", false);
  return JSON.stringify([town, page, isOpen]).replaceAll('"', "");
};
const at = (search: string) => draw(<Address />, { search });
test("a value out of the address keeps its kind, and nonsense there is as at first", () => {
  expect(at("")).toContain("[Lyon,1,false]");
  expect(at("?town=Le+Mans&page=3&open=true")).toContain("[Le Mans,3,true]");
  expect(at("?page=abc")).toContain("[Lyon,1,false]");
});

test("a list in the address is sorted and filtered before the page is sent, and what the page decided stays", () => {
  const asked: string[] = [];
  const known = (address: string) => {
    asked.push(decodeURIComponent(address));
    return [];
  };
  const model = {
    name: "member",
    list: (async () => []) as (options?: object) => Promise<{ id: string }[]>,
  };
  const where = { kind: "full" };
  const Here = () => useList(model, { where }, { inAddress: true }).order;
  const only = encodeURIComponent('{"kind":"half","name":{"has":"an"}}');
  draw(<Here />, { search: `?member-order=-born&member-only=${only}`, known });
  expect(asked[0]).toContain('"order":"-born"');
  expect(asked[0]).toContain('"where":{"kind":"full","name":{"has":"an"}}');
  draw(<Here />, { search: "?member-only=nonsense", known });
  expect(asked[1]).toContain('"where":{"kind":"full"}');
});

test("lines one can put in order have a handle each, and move before or after another", () => {
  const items = [{ id: "a" }, { id: "b" }];
  const html = draw(
    <SortableList label="Tasks" items={items} onMove={() => {}}>
      {({ id }) => <ListItem key={id} id={id} title={id} />}
    </SortableList>,
  );
  expect(html.match(/s-handle/g)).toHaveLength(2);
  expect(moveTo(["a", "b", "c"], "a", "c", true)).toEqual(["b", "c", "a"]);
  expect(moveTo(["a", "b", "c"], "c", "a", false)).toEqual(["c", "a", "b"]);
  expect(moveTo(["a", "b"], "a", "gone", true)).toEqual(["a", "b"]);
});
