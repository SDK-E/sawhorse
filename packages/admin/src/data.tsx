import { useState } from "react";
import { ActionForm, Button, ConfirmButtons, DescriptionList, EmptyState } from "sawhorse/react";
import { Page, Section, Sheet, Table, TextField } from "sawhorse/react";
import { useAction, useList, Value } from "sawhorse/react";
import { Lines, Until, useAsked, type Field, type Known, type Line, type Row } from "./know.tsx";
import { titleOf } from "./links.tsx";

const LEADS = new Set(["link", "file", "image"]);
const CREATED = { name: "created", label: "Created", type: "" };
const useRows = (model: Known, options: object) =>
  useList(model as never, options) as unknown as Omit<ReturnType<typeof useList>, "rows"> & {
    rows: Row[];
  };

/** The records of a model that whoever looks may see. */
export function Records({ model }: { model: Known }) {
  const { name, title, fields = [] } = model;
  const [text, setText] = useState("");
  const found = useAsked<string[]>(`/api/admin/find/${name}?text=${encodeURIComponent(text)}`);
  const only = text && { where: { id: found.value ?? [] } };
  const list = useRows(model, { order: "-created", ...only });
  const short = fields.filter(({ type }) => type !== "longText").slice(0, 6);
  // The first column leads to the record, so it can't be one that leads somewhere itself.
  const first = short.find(({ type }) => !LEADS.has(type)) ?? CREATED;
  const columns = [first, ...[...short, CREATED].filter((one) => one !== first)];
  return (
    <Page title={title} back={{ label: "Data", href: "/admin/data" }} wide>
      <TextField label="Search" type="search" value={text} onChange={setText} />
      {model.writes && <Form label="Add" model={model} />}
      <Table
        label={title}
        of={{ ...list, of: { name, fields: columns } } as never}
        filters={short.flatMap(({ type, name: one }) => (/image|file/.test(type) ? [] : [one]))}
        href={({ id }) => `/admin/data/${name}/${id}`}
        empty={<EmptyState title={emptyOf(model, text, list)} loading={list.loading} />}
      />
    </Page>
  );
}

/** An empty list says why: one sees no more here than anywhere else. */
const emptyOf = ({ read = "own" }: Known, text: string, { loading, error }: Asked): string => {
  if (loading) return "Loading";
  if (text && !error) return "Nothing has this text.";
  return error?.message ?? `Nothing you may see. The model says who may: ${read}.`;
};
type Asked = { loading: boolean; error: Error | undefined };

/** One record with its history. */
export function Record({ model, id, who }: { model: Known; id: string; who: string }) {
  const { name, title, fields = [], writes } = model;
  const { rows, loading, error } = useRows(model, { where: { id } });
  const back = { label: title, href: `/admin/data/${name}` };
  const [row] = rows;
  const none = error?.message ?? "There is no such record, or you may not see it.";
  if (!row)
    return (
      <Page back={back}>
        <EmptyState title={loading ? "Loading" : none} loading={loading} />
      </Page>
    );
  return (
    <Page title={titleOf(fields, row)} back={back}>
      <DescriptionList
        items={[...fields, CREATED].map((field) => ({
          label: field.label,
          value: <Value field={field} value={row[field.name]} />,
        }))}
      />
      {(writes || row["owner"] === who) && <Writing {...{ model, row }} />}
      <History key={JSON.stringify(row)} {...{ model, id }} />
    </Page>
  );
}

/** A button with the form that makes a record, or changes the one it is given. */
function Form({ label, model, row }: { label: string; model: Known; row?: Row }) {
  const { name, title, fields = [] } = model;
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);
  const had = row && fields.map((field) => [field.name, row[field.name]]);
  return (
    <>
      <Button onPress={() => setOpen(true)}>{label}</Button>
      <Sheet {...{ open, title }} onClose={close}>
        <ActionForm
          action={{ name: "admin-write", fields }}
          values={{ ...Object.fromEntries(had ?? []), "-model": name, "-id": row?.id }}
          {...{ label: "Save", onDone: close }}
        />
      </Sheet>
    </>
  );
}

/** Changes a record or removes it. */
function Writing({ model, row }: { model: Known; row: Row }) {
  const [removing, setRemoving] = useState(false);
  const { run, status } = useAction<object, string>({ name: "admin-remove" });
  const remove = async () => {
    if (await run({ model: model.name, id: row.id })) location.assign(`/admin/data/${model.name}`);
  };
  if (removing)
    return (
      <ConfirmButtons
        confirm={{ label: "Remove it", onPress: () => void remove() }}
        cancel={{ label: "Keep it", onPress: () => setRemoving(false) }}
        status={status}
      />
    );
  return (
    <>
      <Form label="Change" {...{ model, row }} />
      <Button variant="ghost" onPress={() => setRemoving(true)}>
        Remove
      </Button>
    </>
  );
}

type Change = Line & { call: string; made: boolean; before: Row | null; after: Row | null };
/** Who changed it, when, and what it was before. */
const NONE = "Nothing is written down. A model with history: false keeps none.";
function History({ model, id }: { model: Known; id: string }) {
  const asked = useAsked<Change[]>(`/api/admin/history/${model.name}/${id}`);
  const lineOf = (change: Change) => ({
    id: change.id,
    title: `${change.made ? "Made" : "Changed"} by: ${change.by}`,
    description: differenceOf(change, model.fields),
    end: change.at,
    href: `/admin/calls/${change.call}`,
  });
  return (
    <Section title="History">
      <Until asked={asked}>
        {(changes) => <Lines label="History" empty={NONE} of={changes.map(lineOf)} />}
      </Until>
    </Section>
  );
}
/** What the fields were before that became different. */
const differenceOf = ({ before, after }: Change, fields: readonly Field[] = []): string =>
  fields
    .filter(({ name }) => before && JSON.stringify(before[name]) !== JSON.stringify(after?.[name]))
    .map(({ name, label }) => `${label}, before: ${before?.[name] ?? "nothing"}`)
    .join(". ");
