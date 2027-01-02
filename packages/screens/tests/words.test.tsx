import {
  AppShell,
  List,
  ListItem,
  NotFound,
  Page,
  Select,
  Table,
  ThemeProvider,
} from "@sdk-e/sawhorse-screens";
import {
  ActionForm,
  Anchor,
  FieldKinds,
  Inside,
  useAction,
  History,
  useList,
  VisitContext,
} from "@sdk-e/sawhorse-screens/live";
import type { ReactNode } from "react";
import { renderToString } from "react-dom/server";
import { expect, test, vi } from "vitest";
import { Approval } from "../src/live/approval.tsx";
import { AskError, isAsked, listen, type Call } from "../src/live/client.ts";
import { errorsOf } from "../src/live/form.tsx";
import { watch } from "../src/live/watch.ts";
import { useWriter, wordsOf, type FieldProps } from "../src/values.ts";

/** What a person reads. */
const read = (part: ReactNode, locale = "en"): string =>
  renderToString(<ThemeProvider locale={locale}>{part}</ThemeProvider>)
    .replace(/<style.*?<\/style>/gs, "")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();

const Written = ({ value }: { value: unknown }) => <p>{useWriter()(value)}</p>;

const question: Call = {
  id: "1",
  parent: "0",
  name: "reserveSeed:ask",
  who: null,
  input: { packets: 5, variety: "Black Krim", pickUp: "2027-03-02" },
  output: null,
  trouble: null,
  status: "waiting",
  at: "2027-01-01T10:00:00Z",
  ended: null,
};
const onAnswer = async (): Promise<void> => {};

test("a name from the code becomes words", () => {
  expect(["reserve-seed", "reserveSeed", "reserve_seed"].map(wordsOf)).toEqual(
    Array.from({ length: 3 }, () => "Reserve seed"),
  );
});

test.each([
  [5000, "en", "5,000"],
  [true, "en", "Yes"],
  ["2027-03-02", "fr", "2 mars 2027"],
  [["a", "b"], "en", "a, b"],
  [{ packets: 5, pickUp: null }, "en", "Packets: 5, Pick up:"],
])("%j is written for a person", (value, locale, words) => {
  expect(read(<Written value={value} />, locale)).toBe(words);
});

test("an approval says what will happen, and never shows data", () => {
  const plain = read(<Approval question={question} onAnswer={onAnswer} />);
  expect(plain).toBe(
    "Reserve seed Packets 5 Variety Black Krim Pick up March 2, 2027 Yes, do it No",
  );
  const fields = [
    { name: "packets", label: "How many packets", type: "number" },
    { name: "variety", label: "Variety", type: "choice" },
  ];
  const tools = { reserveSeed: { title: "Put seed aside", fields } };
  expect(read(<Approval {...{ question, tools, onAnswer }} />)).toMatch(
    /^Put seed aside How many packets 5 Variety Black krim/,
  );
  const own = { ...question, question: "Put 5 packets aside for you?" };
  expect(read(<Approval question={own} onAnswer={onAnswer} />)).toMatch(/^Put 5 packets aside/);
});

test("a tool as the code has it, with nothing said about its fields, is no trouble", () => {
  const tools = { reserveSeed: { name: "reserve-seed", execute: () => 1 } };
  expect(read(<Approval {...{ question, tools, onAnswer }} />)).toMatch(/^Reserve seed Packets 5/);
});

test("what may have happened already is asked in words of its own", () => {
  const again = { ...question, name: "reserveSeed:again" };
  const named = { ...question, name: "settle:pay" };
  expect(read(<Approval question={named} onAnswer={onAnswer} />)).toMatch(/^Settle: pay Packets/);
  expect(read(<Approval question={again} onAnswer={onAnswer} />)).toMatch(/happened already/);
  expect([isAsked(again), isAsked({ ...question, name: "reserveSeed" })]).toEqual([true, false]);
});

test("a kind of field of one's own is asked for and shown by its own part", () => {
  const fields = [{ name: "place", label: "Place", type: "map" }];
  const map = { form: () => <i>a map to press</i>, show: () => <i>a small map</i> };
  const both = (
    <FieldKinds value={{ map }}>
      <FieldKinds value={{ other: {} }}>
        <ActionForm action={{ name: "meet", fields }} />
      </FieldKinds>
      <Table of={{ of: { name: "meeting", fields }, rows: [{ id: "1", place: "4,5" }] }} />
    </FieldKinds>
  );
  expect(read(both)).toBe("a map to press Meet Place a small map");
});

test("a form and a table are made from what an action and a model say of themselves", () => {
  const fields = [
    { name: "kind", label: "Kind", type: "choice", options: ["hand", "motor"], default: "hand" },
    { name: "price", label: "Price per day", type: "money", optional: true },
  ];
  const form = <ActionForm action={{ name: "add-tool", fields }} variant="ghost" />;
  expect(read(form)).toMatch(/^Kind Hand Motor Price per day .*Add tool$/);
  const rows = [{ id: "1", kind: "motor", price: 12.5 }];
  const of = { of: { name: "tool", title: "Tools", fields }, rows };
  expect(read(<Table of={of} />)).toBe("Tools Kind Price per day Motor 12.5");
  expect(read(<Table of={of} title="To lend" />)).toMatch(/^To lend Kind/);
  expect(read(<Table of={of} title="" />)).toBe("Kind Price per day Motor 12.5");
});

test("a long choice shows what is chosen before it is opened", () => {
  const options = Array.from({ length: 12 }, (_, at) => ({ value: `${at}`, label: `Month ${at}` }));
  expect(read(<Select label="Month" options={options} value="3" onChange={() => {}} />)).toMatch(
    /^Month .*Month 3/,
  );
});

test("an action for a button of your own takes what its schema takes, and stands outside a page too", () => {
  const lend = {
    name: "lend",
    inputSchema: {} as { "~standard": { types?: { input: { to: string; days?: number } } } },
    execute: async () => ({ until: "2027-01-15" }),
  };
  const Lend = () => {
    const { run, loading, status } = useAction(lend);
    const press = async (): Promise<string | undefined> => (await run({ to: "Ben" }))?.until;
    // @ts-expect-error: who gets it is needed
    const wrong = () => run({ days: 2 });
    return <p>{[loading, status, press, wrong].length}</p>;
  };
  expect(renderToString(<Lend />)).toBe("<p>4</p>");
});

/** Stands in for the browser's line to the server, and for its window. */
function withLines() {
  vi.useFakeTimers();
  const opened: Line[] = [];
  class Line extends EventTarget {
    static readonly CLOSED = 2;
    readyState = 2;
    close = vi.fn();
    constructor() {
      super();
      opened.push(this);
    }
  }
  const page = new EventTarget();
  vi.stubGlobal("EventSource", Line);
  vi.stubGlobal("addEventListener", page.addEventListener.bind(page));
  return { opened, page };
}

test("a line the server refused, while it is being replaced, is opened again", () => {
  const { opened } = withLines();
  const heard: unknown[] = [];
  const stop = listen("/api/live", (said) => heard.push(said));
  opened[0]!.dispatchEvent(new Event("error"));
  vi.advanceTimersByTime(3000);
  opened[1]!.dispatchEvent(new MessageEvent("message", { data: '"tool"' }));
  expect([opened.length, heard]).toEqual([2, ["tool"]]);
  opened[1]!.dispatchEvent(new Event("error"));
  stop();
  vi.advanceTimersByTime(3000);
  expect(opened.length).toBe(2);
  vi.useRealTimers();
});

test("a page one left lets go of its line, and takes it up when one comes back", () => {
  const { opened, page } = withLines();
  const back = () => page.dispatchEvent(Object.assign(new Event("pageshow"), { persisted: true }));
  const stop = listen("/api/live", () => {});
  page.dispatchEvent(new Event("pagehide"));
  expect(opened[0]!.close).toHaveBeenCalled();
  back();
  expect(opened.length).toBe(2);
  stop();
  back();
  expect(opened.length).toBe(2);
  vi.useRealTimers();
});

test("another list on the page asks nothing again of the first one, unless the line broke", () => {
  const { opened } = withLines();
  const said = (at: number, word: string | null) =>
    opened[at]!.dispatchEvent(new MessageEvent("message", { data: JSON.stringify(word) }));
  const [tools, loans, people] = [vi.fn(), vi.fn(), vi.fn()];
  const stops = [watch("tool", tools)];
  vi.advanceTimersByTime(20);
  said(0, null);
  expect(tools).toHaveBeenCalledTimes(1);

  stops.push(watch("loan", loans));
  vi.advanceTimersByTime(20);
  // Until the new line speaks, the old one still tells of changes.
  expect(opened[0]!.close).not.toHaveBeenCalled();
  said(0, "tool");
  said(1, null);
  expect(opened[0]!.close).toHaveBeenCalled();
  expect([tools.mock.calls.length, loans.mock.calls.length]).toEqual([2, 1]);

  opened[1]!.dispatchEvent(new Event("error"));
  stops.push(watch("person", people));
  vi.advanceTimersByTime(20);
  said(opened.length - 1, null);
  expect([tools, loans, people].map((one) => one.mock.calls.length)).toEqual([3, 2, 1]);
  for (const stop of stops) stop();
  vi.advanceTimersByTime(20);
  for (const line of opened.slice(1)) expect(line.close).toHaveBeenCalled();
  vi.useRealTimers();
});

const Tools = () => {
  const { rows, loading } = useList({ name: "tool", list: async () => [{ name: "" }] });
  return (
    <Page title="Tools" description="To borrow">
      {loading ? "…" : rows.map(({ name }) => name)}
    </Page>
  );
};

test("money is shown in its currency, one for all or each in its own", () => {
  const price = { name: "price", label: "Price", type: "money", currency: "EUR" };
  const shown = (field: typeof price, row: object) =>
    read(
      <Table
        of={{ of: { name: "tool", fields: [field] }, rows: [{ id: "1", ...row }] }}
        title=""
      />,
    );
  expect(shown(price, { price: 1234.5 })).toBe("Price €1,234.50");
  expect(shown({ ...price, currency: "pays" }, { price: 5, pays: "JPY" })).toBe("Price ¥5");
  expect(read(<ActionForm action={{ name: "pay", fields: [price] }} />)).toContain("EUR");
  const form = <ActionForm action={{ name: "pay", fields: [price] }} values={{ price: 12.5 }} />;
  expect(renderToString(<ThemeProvider>{form}</ThemeProvider>)).toContain('value="12.50"');
});

test("a table shows the columns one names, and what can be done with each row", () => {
  const fields = [
    { name: "title", label: "What", type: "text" },
    { name: "done", label: "Done", type: "boolean" },
  ];
  const rows = [
    { id: "1", title: "Paint", done: false, created: "2026-12-31" },
    { id: "2", title: "Sail", done: true, created: "2026-12-30" },
  ];
  const drop = { name: "remove-task" };
  const of = { of: { name: "task", title: "Tasks", fields }, rows };
  expect(read(<Table of={of} columns={["title", "created"]} title="" actions={[drop]} />)).toBe(
    "What Created Paint December 31, 2026 Remove task Sail December 30, 2026 Remove task",
  );
  const mine = (row: { done: boolean }) => (row.done ? [] : [drop]);
  expect(read(<Table of={of} columns={["title"]} title="" actions={mine} />)).toBe(
    "What Paint Remove task Sail",
  );
});

test("a list that isn't at its end says so, and a table offers the next ones", () => {
  const all = Array.from({ length: 101 }, (_, at) => ({ id: `${at + 1}`, title: `No. ${at + 1}` }));
  const known = (address: string) => {
    const { limit = 100 } = JSON.parse(new URL(address, "http://x").searchParams.get("options")!);
    return all.slice(0, limit + 1);
  };
  const visit = { path: "/", search: "", language: "en", known, leads: String, say: String };
  const draw = (part: ReactNode) => read(<VisitContext value={visit}>{part}</VisitContext>);
  const fields = [{ name: "title", label: "What", type: "text" }];
  const model = { name: "part", fields, list: async (_options?: object) => all };
  const Parts = ({ limit }: { limit?: number }) => (
    <Table of={useList(model, limit ? { limit } : {})} title="" />
  );
  const shown = draw(<Parts />);
  expect(shown).toContain("No. 100 More");
  expect(shown).not.toContain("No. 101");
  expect(draw(<Parts limit={3} />)).toBe("What No. 1 No. 2 No. 3");
  const Lines = () => {
    const { rows, more } = useList(model, { limit: 2 });
    const lines = rows.map(({ id, title }) => <ListItem key={id} title={title} />);
    return (
      <List label="Parts" more={more}>
        {lines}
      </List>
    );
  };
  expect(draw(<Lines />)).toBe("No. 1 No. 2 More");
});

test("a link is shown and chosen by what people call it", () => {
  const link = { name: "bed", label: "Bed", type: "link", link: "bed" };
  const rows = [{ id: "p", bed: "b1", names: { bed: "North" } }];
  expect(read(<Table of={{ of: { name: "plant", fields: [link] }, rows }} title="" />)).toBe(
    "Bed North",
  );
  const beds = ["South", "North"].map((id) => ({ id, names: { id: id === "South" ? null : id } }));
  const visit = {
    path: "/",
    search: "",
    language: "en",
    known: () => beds,
    leads: (href: string) => href,
    say: (text: string) => text,
  };
  const form = <ActionForm action={{ name: "move", fields: [link] }} />;
  expect(read(<VisitContext value={visit}>{form}</VisitContext>)).toBe("Bed North South Move");
});

test("a history says what was changed, from what to what, and by whom", () => {
  const price = { name: "price", label: "Price", type: "money", currency: "EUR" };
  const bed = { name: "bed", label: "Bed", type: "link", link: "bed" };
  const at = "2026-12-31T10:00:00Z";
  const all = [
    {
      at,
      by: "7",
      action: "sell-plant",
      before: { price: 2, bed: "x" },
      after: { price: 3, bed: "y" },
    },
    { at, by: null, action: "add-plant", before: null, after: { price: 2, bed: "x" } },
  ];
  const visit = {
    path: "/",
    search: "",
    language: "en",
    known: (path: string) => (path === "/api/models/plant/p1/history" ? all : undefined),
    leads: (href: string) => href,
    say: (text: string) => text,
  };
  const drawn = read(
    <VisitContext value={visit}>
      <History
        of={{ name: "plant", fields: [price, bed] }}
        id="p1"
        who={(by) => (by ? "Ana" : "by itself")}
      />
    </VisitContext>,
  );
  expect(drawn).toMatch(
    /Sell plant Price: €2.00 → €3.00 · Bed Ana .* Add plant Price: €2.00 · Bed by itself/,
  );
});

test("a server draws the page as this visitor has it, and hears when there is nothing", () => {
  let missed = false;
  const visit = {
    path: "/tools",
    search: "",
    language: "ar",
    known: (address: string) => (address.startsWith("/api/models/tool?") ? [{ name: "Saw" }] : 0),
    leads: (href: string) => `/shed${href}`,
    say: (text: string) => text,
    miss: () => (missed = true),
  };
  const drawn = (part: ReactNode) =>
    renderToString(<VisitContext value={visit}>{part}</VisitContext>);
  const page = drawn(
    <AppShell name="Shed" items={[{ label: "All", href: "/tools" }]}>
      <Tools />
    </AppShell>,
  );
  expect(page).toContain('<meta name="description" content="To borrow"/>');
  expect(page).toMatch(/dir="rtl".*aria-current="page".*Saw/);
  expect(missed).toBe(false);
  expect(drawn(<NotFound />)).toContain("<title>There is nothing at this address.</title>");
  expect(missed).toBe(true);
});

const Inner = () => (
  <AppShell name="Inner" items={[{ label: "All", href: "/" }]}>
    <Page title="Orders" back={{ label: "All", href: "/" }}>
      <Anchor href="/new">New</Anchor>
      <List label="All">
        <ListItem title="Seven" href="/7" />
      </List>
    </Page>
  </AppShell>
);
test("a page of a project inside another keeps to its place, and has its menu above it", () => {
  const page = renderToString(
    <AppShell name="Outer" items={[{ label: "Home", href: "/" }]}>
      <Inside leads={(href) => `/shop${href}`}>
        <Inner />
      </Inside>
    </AppShell>,
  );
  const links = [...page.matchAll(/ href="([^"]*)"/g)].map(([, href]) => href);
  expect(links).toEqual(["#content", "/", "/shop/", "/shop/", "/shop/new", "/shop/7"]);
  expect(page).toContain('<nav aria-label="Inner"');
});

test("a form asks for groups, lines and several of a choice", () => {
  const step = { name: "value", label: "Value", type: "other" };
  const fields = [
    { name: "opens", label: "Opens", type: "clock" },
    {
      name: "steps",
      label: "Steps",
      type: "list",
      fields: [{ ...step, fields: [{ name: "what", label: "What to do", type: "text" }] }],
    },
    {
      name: "days",
      label: "Days",
      type: "list",
      fields: [{ ...step, type: "choice", options: ["monday", "sunday"] }],
    },
  ];
  const values = { steps: [{ what: "Ask" }, { what: "Pay" }] };
  const words = read(<ActionForm action={{ name: "plan", fields }} values={values} />);
  expect(words.match(/What to do/g)).toHaveLength(2);
  expect(words).toMatch(/Opens.*Steps.*Move up.*Add a line.*Days.*Monday.*Sunday/);
});

test("a kind of field says how several of it are drawn, in a form and in a table", () => {
  const photo = { name: "value", label: "Value", type: "photo" };
  const fields = [{ name: "photos", label: "Photos", type: "list", fields: [photo] }];
  const list = {
    form: ({ field, value }: FieldProps) => (
      <p>{`${field.label} to choose: ${(value as []).length}`}</p>
    ),
    show: ({ value }: { value: unknown }) => <p>{`${(value as []).length} small ones`}</p>,
  };
  const words = read(
    <FieldKinds value={{ photo: { list } }}>
      <ActionForm action={{ name: "show", fields }} values={{ photos: ["a", "b"] }} />
      <Table of={{ of: { name: "show", fields }, rows: [{ id: "1", photos: ["a", "b", "c"] }] }} />
    </FieldKinds>,
  );
  expect(words).toContain("Photos to choose: 2");
  expect(words).toContain("3 small ones");
  expect(words).not.toContain("Add a line");
});

const refused = (...paths: string[][]) =>
  new AskError(
    "Look again.",
    paths.map((path) => ({ path, message: `${path.join()} is wrong` })),
  );
test("what is refused stands at its field, and at the button when nobody sees the field", () => {
  const name = { name: "name", label: "Name", type: "text" };
  expect(errorsOf(refused(["name"]), [name])).toEqual({ name: "name is wrong" });
  expect(errorsOf(refused(["photos", "0"]), [name])).toEqual({ "": "Look again." });
  expect(errorsOf(refused(["name"], ["photos"]), [name])).toEqual({
    name: "name is wrong",
    "": "Look again.",
  });
  expect(errorsOf(refused(), [name])).toEqual({ "": "Look again." });
});

const removal = (along: string[]) =>
  read(<ActionForm action={{ name: "remove-garden", fields: [], along }} />);
test("before something is removed, one reads what goes along with it", () => {
  expect(removal(["Bed", "Plant"])).toBe("What belongs to it goes too: Bed, Plant. Remove garden");
  expect(removal([])).toBe("Remove garden");
});
