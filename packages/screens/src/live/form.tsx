import { useState, type FormEvent } from "react";
import { Button } from "../button.tsx";
import { Checkbox, DatePicker, NumberField, TextField } from "../fields.tsx";
import { Column } from "../layout.tsx";
import { useSay, useTheme } from "../provider.tsx";
import { Select } from "../select.tsx";
import {
  choicesOf,
  isCurrency,
  useKind,
  wordsOf,
  type FieldInfo,
  type FieldProps,
} from "../values.ts";
import { useSending } from "./action.ts";
import { AskError, type Call } from "./client.ts";
import { useList } from "./list.ts";
import { partFor } from "./nested.tsx";

export interface ActionFormProps {
  /** What it does, and what it must know for that. A workflow goes on after the form is sent. */
  action: {
    name: string;
    kind?: string;
    title?: string;
    fields?: readonly FieldInfo[];
    /** Of one that removes: what else goes, because it belongs to it. */
    along?: readonly string[];
  };
  /** What stands in the fields at first: a whole record will do. A name in `hidden` is not shown, and sent as the page knows it at the press. */
  values?: object;
  hidden?: readonly string[];
  /** Sent once for each of these ids, one after the other. It stops at the first that is refused. */
  each?: readonly string[];
  /** With the id of each that is done. */
  onEach?: (id: string) => void;
  /** Where it is sent, when that is not its own address. */
  to?: string;
  /** The words of the button. Without them: the title of the action. */
  label?: string;
  /** `ghost` for what one does on the side: a quiet button. */
  variant?: "primary" | "ghost";
  /** With what came out, or of a workflow with the `id` of what has begun. */
  onDone?: (output: unknown) => void;
}

/** A box that nobody ticked is a no. */
const startOf: Record<string, unknown> = { boolean: false };
const firstOf = ({ name, type, default: usual }: FieldInfo, given: Record<string, unknown>) =>
  given[name] ?? usual ?? startOf[type];
type Filled = Readonly<Record<string, unknown>>;
const isEmpty = (value: unknown): boolean => value === undefined || value === null || value === "";

const sayOf = (fields: readonly FieldInfo[], words: string) =>
  Object.fromEntries(fields.map(({ name }) => [name, words]));

/** Some fields give a promise, such as a file on its way, also inside of lists and groups. */
async function ready(value: unknown): Promise<unknown> {
  const now = await value;
  if (Array.isArray(now)) return Promise.all(now.map(ready));
  if (typeof now !== "object" || now?.constructor !== Object) return now;
  const all = Object.entries(now).map(async ([name, one]) => [name, await ready(one)]);
  return Object.fromEntries(await Promise.all(all));
}

/** Sends it once, or once for each id. Gives the last answer, or nothing when one was refused. */
async function sendEach(
  send: (input: unknown) => Promise<Call | undefined>,
  values: Record<string, unknown>,
  { each, onEach }: Pick<ActionFormProps, "each" | "onEach">,
): Promise<Call | undefined> {
  if (!each) return send(ready(values));
  let made: Call | undefined;
  for (const id of each) {
    made = await send(ready({ ...values, id }));
    if (!made) return undefined;
    onEach?.(id);
  }
  return made;
}

/** Text may be empty. What else was emptied is not there, and what stood there goes. */
const emptied = (fields: readonly FieldInfo[], values: Filled, given: Filled) =>
  Object.fromEntries(
    fields
      .filter((one) => one.optional && !/text/i.test(one.type) && isEmpty(values[one.name]))
      .map(({ name }) => [name, isEmpty(given[name]) ? undefined : null]),
  );

/** Before something is removed, one reads what goes with it. */
function Along({ along = [] }: ActionFormProps["action"]) {
  const { alongGo } = useTheme().strings;
  const names = along.map(useSay()).join(", ");
  return names && <p>{`${alongGo} ${names}.`}</p>;
}

/** A form made from an action. It sends it, and says beside each field what the server refused. */
export function ActionForm(props: ActionFormProps) {
  const { action, hidden = [], onDone, to } = props;
  const { kind = "action", title = wordsOf(action.name), fields = [] } = action;
  const shown = fields.filter(({ name }) => !hidden.includes(name));
  const given: Record<string, unknown> = { ...props.values };
  const first = Object.fromEntries(fields.map((one) => [one.name, firstOf(one, given)]));
  const [typed, setValues] = useState(first);
  const values = { ...typed, ...Object.fromEntries(hidden.map((name) => [name, first[name]])) };
  const { strings } = useTheme();
  const say = useSay();
  const [missing, setMissing] = useState<Record<string, string>>();
  const { send, loading, error, call, status } = useSending(to ?? `/api/${kind}s/${action.name}`);
  const errors = missing ?? (error ? errorsOf(error, shown) : {});
  const submit = async (event: FormEvent): Promise<void> => {
    event.preventDefault();
    const empty = shown.filter((one) => !one.optional && isEmpty(values[one.name]));
    if (empty.length > 0) return setMissing(sayOf(empty, strings.needed));
    setMissing(undefined);
    const made = await sendEach(send, { ...values, ...emptied(fields, values, given) }, props);
    if (!made) return;
    setValues(first);
    onDone?.(to || kind === "workflow" ? made : made.output);
  };
  return (
    <form onSubmit={(event) => void submit(event)} noValidate>
      <Column>
        {shown.map((field) => (
          <FieldOf
            key={field.name}
            field={field}
            value={values[field.name]}
            error={errors[field.name]}
            onChange={(value) => setValues((before) => ({ ...before, [field.name]: value }))}
          />
        ))}
        <Along {...action} />
        <Button
          type="submit"
          variant={props.variant}
          loading={loading}
          status={errors[""] ? { text: errors[""], urgent: true } : call && (status ?? "✓")}
        >
          {props.label ?? say(title)}
        </Button>
      </Column>
    </form>
  );
}

/** What is wrong, by the name of its field, and under "" what is about all of it or about a field nobody sees. */
export function errorsOf(error: unknown, shown: readonly FieldInfo[]): Record<string, string> {
  const details = error instanceof AskError ? error.details : [];
  const all = { "": (error as Error).message };
  const named = details.map(({ path, message }) => {
    const name = String([path].flat()[0] ?? "");
    return shown.some((field) => field.name === name) ? { [name]: message } : all;
  });
  return named.length > 0 ? Object.assign({}, ...named) : all;
}

/** One field, drawn by the part that fits its type. For a form of your own. */
export function FieldOf(props: FieldProps) {
  const { value, error, onChange } = props;
  const say = useSay();
  const { type, optional } = props.field;
  const label = say(props.field.label);
  const field = { ...props.field, label };
  const Own = useKind(field)?.form ?? partFor(field);
  if (Own) return <Own {...props} field={field} />;
  const same = { label, error, onChange, required: !optional };
  const text = typeof value === "string" ? value : "";
  if (type === "boolean") return <Checkbox {...same} value={value === true} />;
  if (type === "number" || type === "money")
    return (
      <NumberField
        {...same}
        value={typeof value === "number" ? value : null}
        currency={isCurrency(field.currency) ? field.currency : undefined}
      />
    );
  if (type === "date") return <DatePicker {...same} value={text} />;
  if (type === "choice") return <Select {...same} options={choicesOf(field, say)} value={text} />;
  return <TextField {...same} value={text} multiline={type === "longText"} />;
}

/** All records of a model that this person may see, by what people call them: who picks one has to find it. */
export function useRecords(link: string) {
  const { rows } = useList({ name: link } as Named, { limit: Infinity });
  return rows
    .map(({ id, names }) => ({ value: id, label: names.id ?? id }))
    .toSorted((a, b) => a.label.localeCompare(b.label));
}
/** One of the records this person may see. */
export function RecordField({ field, value, error, onChange }: FieldProps) {
  const { label, link = "", optional = false } = field;
  const none = optional ? [{ value: "", label: "—" }] : [];
  return (
    <Select
      {...{ label, error, required: !optional }}
      options={[...none, ...useRecords(link)]}
      value={typeof value === "string" ? value : ""}
      onChange={(id) => onChange(id || undefined)}
    />
  );
}
interface Named {
  name: string;
  list: (options?: object) => Promise<{ id: string; names: { id: string | null } }[]>;
}
