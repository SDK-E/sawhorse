import { useEffect, useRef, useState } from "react";
import {
  ask,
  Button,
  Column,
  ConfirmButtons,
  List,
  ListItem,
  Select,
  Sheet,
  StatusText,
  Text,
  useSay,
  type Status,
} from "sawhorse/react";
import type { Wrong } from "./check.ts";
import type { Answer, Filled } from "./spreadsheets.ts";

/** 01/02 is the first of February in a British browser, and the second of January in an American one. */
export const regionOf = (language: string, asked: readonly string[]): string =>
  asked.find((one) => one.startsWith(`${language}-`)) ?? language;
const zone = (): string => Intl.DateTimeFormat().resolvedOptions().timeZone;
/** Lines that are shown at first. */
const SOME = 10;
/** In place of a column. */
const NONE = "none";
const STAY_OUT =
  "The wrong ones stay out. Repair them in your file and give it again, or go on without them.";

interface ListLike {
  of: { name: string };
  order?: string | undefined;
  where?: object;
  filters?: object;
}
export interface DownloadProps {
  /** A model, or a list of `useList`: then it is sorted and filtered as it is on the page. */
  of: { name: string } | ListLike;
  /** Which records, as for a `Table`. Left out: all that this person may see. */
  where?: object;
  /** `"name"`, or `"-created"`. */
  order?: string;
  /** Which fields. Left out: all. */
  columns?: readonly string[];
  /** For other programs: `"csv"`. */
  as?: "xlsx" | "csv";
  label?: string;
}
/** What a list shows now. What the page has decided counts before the filters. */
export const askedOf = (of: DownloadProps["of"]) =>
  "name" in of
    ? { name: of.name }
    : { name: of.of.name, order: of.order, where: { ...of.filters, ...of.where } };

/** A button that gives the records of a model as a file of Excel. */
export function Download({ of, as = "xlsx", label = "Download", ...given }: DownloadProps) {
  const say = useSay();
  const get = () => {
    const { name, ...list } = askedOf(of);
    const options = { ...list, ...given };
    const asks = new URLSearchParams({ options: JSON.stringify(options), zone: zone() });
    location.assign(`/api/spreadsheets/${name}.${as}?${asks}`);
  };
  return (
    <Button variant="ghost" onPress={get}>
      {say(label)}
    </Button>
  );
}

/** Sends the file to be looked at, and with `take` to be kept. */
async function send(name: string, file: File, columns: Columns, take = false): Promise<Answer> {
  const asks = new URLSearchParams({
    action: name,
    zone: zone(),
    columns: JSON.stringify(columns),
  });
  if (take) asks.set("take", "yes");
  const answer = await fetch(`/api/spreadsheets/read?${asks}`, {
    method: "POST",
    headers: {
      "x-language": regionOf(document.documentElement.lang, navigator.languages),
      "content-type": "application/octet-stream",
    },
    body: file,
  });
  const said = await answer.json().catch(() => ({}));
  if (answer.ok) return said as Answer;
  throw new Error(said.message ?? (answer.status === 413 ? "This file is too big." : ""));
}
type Columns = Record<string, number | null>;
interface State {
  status: string;
  done: number;
  trouble: string | null;
  filled: Filled | null;
}

/** How far it is, asked each second until it is over. */
function useFilling(call: string | undefined): State | undefined {
  const [state, setState] = useState<State>();
  const over = state && ["done", "failed"].includes(state.status);
  useEffect(() => {
    if (!call || over) return;
    const look = () =>
      ask<State>(`/api/spreadsheets/calls/${call}`).then(setState, () => undefined);
    const clock = setInterval(look, 1000);
    return () => clearInterval(clock);
  }, [call, over]);
  return state;
}

/** What is wrong, each mistake once, with the lines that have it. */
function WrongOnes({ wrong }: { wrong: readonly Wrong[] }) {
  const say = useSay();
  const [shown, setShown] = useState(SOME);
  if (wrong.length === 0) return null;
  return (
    <List
      label={say("What is wrong")}
      more={wrong.length > shown ? () => setShown(shown + SOME) : undefined}
    >
      {wrong.slice(0, shown).map(({ lines, field, message }, at) => (
        <ListItem
          key={at}
          title={`${field ? `${say(field)}: ` : ""}${say(message)}`}
          description={say(
            `In line ${lines.slice(0, 5).join(", ")}${lines.length > 5 ? " …" : ""}`,
          )}
          value={lines.length > 1 ? lines.length : undefined}
        />
      ))}
    </List>
  );
}

interface ColumnsProps {
  said: Answer;
  onChange: (columns: Columns) => void;
}
/** Which column goes where. Only what has to be chosen is asked, until somebody wants to see all. */
function ChooseColumns({ said, onChange }: ColumnsProps) {
  const say = useSay();
  const [all, setAll] = useState(false);
  const { fields, columns, examples } = said;
  const options = columns.map((name, at) => ({
    value: String(at),
    label: examples[at] ? say(`${name}, for example ${examples[at]}`) : name,
  }));
  const choose = (field: string, value: string) =>
    onChange({
      ...Object.fromEntries(fields.map(({ name, column }) => [name, column])),
      [field]: value === NONE ? null : Number(value),
    });
  return (
    <Column>
      {fields
        .filter(({ column, optional }) => all || (column === null && !optional))
        .map(({ name, label, column, optional }) => (
          <Select
            key={name}
            label={say(label)}
            required={!optional}
            options={[{ value: NONE, label: say("Nothing") }, ...options]}
            value={column === null ? NONE : String(column)}
            onChange={(value) => choose(name, value)}
          />
        ))}
      {!all && (
        <Button variant="ghost" onPress={() => setAll(true)}>
          {say("Choose the columns")}
        </Button>
      )}
    </Column>
  );
}

export interface FillFromSpreadsheetProps {
  /** What is done for each line. It stands in `fill` of the add-on too. */
  action: { name: string };
  label?: string;
}
/** A file somebody chose, and what the server says of it. */
function useFile(name: string) {
  const say = useSay();
  const [file, setFile] = useState<File>();
  const [said, setSaid] = useState<Answer>();
  const [status, setStatus] = useState<Status>();
  const look = async (one: File, columns: Columns = {}, take = false) => {
    setFile(one);
    setStatus({ text: one.name, loading: true });
    try {
      setSaid(await send(name, one, columns, take));
      setStatus(undefined);
    } catch (error) {
      const text = (error as Error).message;
      setStatus({ text: say(text || "This didn't work. Try again."), urgent: true });
    }
  };
  return { file, said, status, look, close: () => setSaid(undefined) };
}
/** A button that takes a file of Excel or CSV, shows what is right and wrong in it, and then adds its lines. */
export function FillFromSpreadsheet(props: FillFromSpreadsheetProps) {
  const { action, label = "Fill from a file" } = props;
  const say = useSay();
  const input = useRef<HTMLInputElement>(null);
  const { file, said, status, look, close } = useFile(action.name);
  const open = said && file;
  return (
    <>
      <input
        ref={input}
        type="file"
        hidden
        accept=".xlsx,.csv,.tsv,.txt"
        onChange={({ target }) => {
          const [one] = target.files ?? [];
          if (one) void look(one);
          target.value = "";
        }}
      />
      <Button
        variant="ghost"
        onPress={() => input.current?.click()}
        status={open ? undefined : status}
      >
        {say(label)}
      </Button>
      {open && (
        <Sheet open title={file.name} keepOpen onClose={close}>
          {said.call ? (
            <Filling call={said.call} all={said.right} />
          ) : (
            <Looked
              said={said}
              status={status}
              onLook={(columns, take) => void look(file, columns, take)}
              onOther={() => input.current?.click()}
              onClose={close}
            />
          )}
        </Sheet>
      )}
    </>
  );
}

/** The lines are being kept, or it is over. It goes on when this is closed. */
function Filling({ call, all }: { call: string; all: number }) {
  const say = useSay();
  const { status, filled, trouble, done = 0 } = useFilling(call) ?? {};
  const text = trouble ?? (filled ? `Added: ${filled.added}.` : `${done} of ${all}`);
  const loading = status !== "done" && status !== "failed";
  return (
    <Column>
      <StatusText status={{ text: say(text), loading, urgent: Boolean(trouble) }} />
      <WrongOnes wrong={filled?.wrong ?? []} />
    </Column>
  );
}

interface LookedProps {
  said: Answer;
  status: Status | undefined;
  onLook: (columns: Columns, take?: boolean) => void;
  onOther: () => void;
  onClose: () => void;
}
/** What a file says, before anything of it is kept. */
function Looked({ said, status, onLook, onOther, onClose }: LookedProps) {
  const say = useSay();
  const { right, lines, wrong, fields } = said;
  const columns = Object.fromEntries(fields.map(({ name, column }) => [name, column]));
  const loading = status?.loading ?? false;
  return (
    <Column>
      <Text>{say(`Lines that are right: ${right} of ${lines}.`)}</Text>
      <ChooseColumns said={said} onChange={onLook} />
      <WrongOnes wrong={wrong} />
      {wrong.length > 0 && <Text>{say(STAY_OUT)}</Text>}
      <ConfirmButtons
        confirm={
          right > 0
            ? { label: say(`Add ${right}`), onPress: () => onLook(columns, true), loading }
            : { label: say("Choose another file"), onPress: onOther, loading }
        }
        cancel={{ label: say("Cancel"), onPress: onClose }}
        status={status}
      />
    </Column>
  );
}
