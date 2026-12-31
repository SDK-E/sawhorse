import { useState } from "react";
import { ActionForm, Checkbox, Column, FieldOf, List, ListItem, Page, Row } from "sawhorse/react";
import { Section, Sheet, StatusText, Text, useAction, Value, Button } from "sawhorse/react";
import type { FieldProps } from "sawhorse/react";
import type { Told, Whole } from "./answers.ts";
import { useAsked } from "./asked.ts";
import { Refused } from "./page.tsx";

type Field = FieldProps["field"];
const press = (label: string, onPress: () => void) => (
  <Button variant="ghost" {...{ onPress }}>
    {label}
  </Button>
);

/** What the form is about: a line there is, or nobody yet. */
type Editing = Partial<Told>;

/** One setting: what it is now and for whom, why, and all that was. */
export function One({ name }: { name: string }) {
  const [asks, setAsks] = useState<Asks>({});
  const given = Object.entries({ ...asks.whom, at: asks.at }).filter(([, value]) => value);
  const { value: one, error } = useAsked<Whole>(
    `/api/settings/all/${name}?${new URLSearchParams(given as string[][])}`,
  );
  const [editing, setEditing] = useState<Editing>();
  const { run, status } = useAction<object, string>({ name: "setting-take-back" });
  if (!one) return <Refused error={error} />;
  const { field, title, description, by, value } = one;
  const done = () => setEditing(undefined);

  const change = (line: Told) => (
    <Row>
      {press("Change", () => setEditing(line))}
      {line.id && press("End it", () => setEditing({ ...line, usual: true }))}
    </Row>
  );
  const takeBack = ({ id, state }: Told) => {
    const back = state !== "Taken back";
    return press(back ? "Take back" : "Bring back", () => void run({ id, back }));
  };
  return (
    <Page title={title} intro={description} back={{ label: "Settings", href: "/admin/settings" }}>
      <Section title="Now">
        <Lines label="Now" {...{ field, menu: change }} lines={one.counts} />
        {by.length > 0 && press("Add an exception", () => setEditing({ value }))}
      </Section>
      {by.length > 0 && <Why {...{ one, asks, error }} onChange={setAsks} />}
      <Section title="History">
        <StatusText status={status} />
        <Lines label="History" {...{ field, menu: takeBack }} lines={one.history} />
      </Section>
      <Sheet open={!!editing} onClose={done} title={editing?.people ?? "For some"}>
        {editing && <Change {...{ one, editing }} onDone={done} />}
      </Sheet>
    </Page>
  );
}

const written = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });
const saidOf = ({ id, by, from, until, reason, state }: Told): string =>
  id
    ? `${state === "Counts" ? "" : `${state}. `}From ${written.format(from)}${until ? ` until ${written.format(until)}` : ""}, by ${by || "the project"}: ${reason}`
    : "As it came";

interface LinesProps {
  label: string;
  field: Field;
  lines: readonly Told[];
  menu?: (line: Told) => React.ReactNode;
}
/** Values under each other: for whom, since when, by whom and why. */
const Lines = ({ label, field, lines, menu }: LinesProps) => (
  <List label={label} empty="Nothing yet.">
    {lines.map((line) => (
      <ListItem
        key={line.id}
        title={line.people}
        description={saidOf(line)}
        value={line.usual ? "As it came" : <Value field={field} value={line.value} />}
        menu={menu?.(line)}
      />
    ))}
  </List>
);

/** The form of a change. It asks for whom and for a time only where that is wanted. */
function Change({ one, editing, onDone }: { one: Whole; editing: Editing; onDone: () => void }) {
  const [timed, setTimed] = useState(false);
  const { people, usual = false, whom, share, value } = editing;
  const some = one.by.includes("person") ? [whomOf(one), SHARE] : [whomOf(one)];
  const fields = [
    ...(people ? [] : some),
    ...(usual ? [] : [one.field]),
    { name: "reason", label: "Why?", type: "text" },
    ...(timed ? [timeOf("from", "From"), timeOf("until", "Until")] : []),
  ];
  return (
    <Column>
      <ActionForm
        action={{ name: "setting-set", fields }}
        values={{ setting: one.name, value, whom, share, usual }}
        label={usual ? "End it" : "Save"}
        onDone={onDone}
      />
      <Checkbox label="Later, or only for a time" value={timed} onChange={setTimed} />
    </Column>
  );
}
const timeOf = (name: string, label: string) => ({ name, label, type: "time", optional: true });
const SHARE = { name: "share", label: "Only so many in 100", type: "number", optional: true };

const WORDS: Record<string, string> = {
  person: "Person, by mail address",
  organization: "Company",
};
const wordFor = (name: string): string => WORDS[name] ?? name[0]!.toUpperCase() + name.slice(1);
/** For whom: a field for each word this setting may differ by. */
const whomOf = ({ by, known }: Whole): Field => ({
  name: "whom",
  label: "For whom",
  type: "group",
  optional: true,
  fields: by.map((name) => {
    const type = known[name] ? "choice" : "text";
    return { name, label: wordFor(name), type, optional: true, options: known[name] };
  }),
});

type Asks = { whom?: Record<string, string>; at?: string };
interface WhyProps {
  one: Whole;
  asks: Asks;
  error: Error | undefined;
  onChange: (asks: Asks) => void;
}
/** Pick somebody and a moment, and see what they have, and why. */
function Why({ one, asks, error, onChange }: WhyProps) {
  const order = one.by.map((name) => wordFor(name).split(",")[0]).join(", then ");
  const ask = (field: Field, name: keyof Asks, wrong = "") => (
    <FieldOf
      {...{ field, value: asks[name], error: wrong }}
      onChange={(value) => onChange({ ...asks, [name]: value })}
    />
  );
  return (
    <Section title="Why this value?">
      <Text muted>Say who it is, and see what they get: the first line counts.</Text>
      {ask(whomOf(one), "whom", error?.message)}
      {ask(timeOf("at", "When? Empty is now"), "at")}
      <Lines label="Why this value?" field={one.field} lines={one.why} />
      {one.by.length > 1 && (
        <Text muted>
          When two exceptions fit the same person, this order decides, and the last one wins:{" "}
          {order}. The project's code says it.
        </Text>
      )}
    </Section>
  );
}
