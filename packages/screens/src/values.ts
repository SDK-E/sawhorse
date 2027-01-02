import { createContext, createElement, useContext, useMemo, useSyncExternalStore } from "react";
import type { ComponentType, ProviderProps, ReactNode } from "react";
import { useLocale } from "react-aria-components";
import { VisitContext, type Visit } from "./visit.ts";
import { useSay, useTheme } from "./provider.tsx";

/** One field of a model or an action, as the server describes it. */
export interface FieldInfo {
  name: string;
  label: string;
  type: string;
  optional?: boolean;
  /** What stands in it at first. */
  default?: unknown;
  /** The model a link leads to. */
  link?: string | undefined;
  /** Of money: `"EUR"`, or the name of the field that says it. */
  currency?: string | undefined;
  options?: readonly (string | { value: string; label: string })[] | undefined;
  /** Of a group, what is in it. Of a list, what each line is, as the only one. */
  fields?: readonly FieldInfo[] | undefined;
}

/** What a part gets that asks for one kind of field. */
export interface FieldProps {
  field: FieldInfo;
  value: unknown;
  /** What the server refused about it. */
  error: string | undefined;
  /** Given a promise, the form waits for it before it is sent. */
  onChange: (value: unknown) => void;
}
/** What an agent has said so far to what somebody said last. */
export interface Said {
  /** Of the call: another one is another answer. */
  id: string;
  text: string;
  /** Nothing more comes. */
  over: boolean;
}
/** How a kind of field is asked for in a form and shown in a table. */
export interface FieldKind {
  form?: ComponentType<FieldProps>;
  show?: ComponentType<{ field: FieldInfo; value: unknown }>;
  /** The same for a list of them, such as several pictures at once. Left out: line by line. */
  list?: Pick<FieldKind, "form" | "show">;
  /** Of files: sends one and gives its id. `<Chat>` then takes files too. */
  send?: (file: File) => Promise<string>;
  /** Of `voice`: stands beside the field of every `<Chat>`, tells it what it heard and may read out what is said. */
  talk?: ComponentType<{ tell: (text: string) => void; said: Said | undefined }>;
}
type Kinds = Readonly<Record<string, FieldKind>>;
const Given = createContext<Kinds>({});
/** Parts of your own for kinds of field: `<FieldKinds value={{ map: { form: MapField, show: SmallMap } }}>`. They add to those around them. */
export const FieldKinds = ({ value, children }: ProviderProps<Kinds>): ReactNode =>
  createElement(Given, { value: { ...useKinds(), ...value } }, children);
export const useKinds = (): Kinds => useContext(Given);
/** The parts of your own for this field. */
export function useKind({ type, fields: [line] = [] }: FieldInfo): FieldKind | undefined {
  const kinds = useKinds();
  return kinds[type] ?? (type === "list" && line ? kinds[line.type]?.list : undefined);
}

/** "reserve-seed" and "reserveSeed" are "Reserve seed". */
export function wordsOf(name: string): string {
  const words = name
    .replace(/([a-z\d])([A-Z])/g, "$1 $2")
    .replace(/[-_.]+/g, " ")
    .trim()
    .toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

export const isCurrency = (name = ""): boolean => /^[A-Z]{3}$/.test(name);
const DAY = /^\d{4}-\d\d-\d\d$/;
const MOMENT = /^\d{4}-\d\d-\d\dT\d\d:\d\d/;

/** What can be chosen, with its words in the language of the page. */
export const choicesOf = ({ options = [] }: FieldInfo, say: Visit["say"]) =>
  options.map((one) => {
    const { value, label } = typeof one === "string" ? { value: one, label: wordsOf(one) } : one;
    return { value, label: say(label) };
  });

const never = () => () => {};
/** Where this person's clock stands. A server doesn't know it: a page is drawn with the time zone of the project, and right after it is there with the hours of its place. */
export function useZone(): string {
  const { zone = "UTC" } = useContext(VisitContext);
  return useSyncExternalStore(
    never,
    () => new Intl.DateTimeFormat().resolvedOptions().timeZone,
    () => zone,
  );
}

/** Writes any value the way the person's language does, and never as data. */
export function useWriter(): (value: unknown, type?: string, currency?: string) => string {
  const { locale } = useLocale();
  const { yes, no } = useTheme().strings;
  const say = useSay();
  const timeZone = useZone();
  return useMemo(() => {
    const number = new Intl.NumberFormat(locale);
    const day = new Intl.DateTimeFormat(locale, { dateStyle: "long", timeZone: "UTC" });
    const moment = new Intl.DateTimeFormat(locale, {
      dateStyle: "medium",
      timeStyle: "short",
      timeZone,
    });
    const ofText = (text: string, type: string): string => {
      if (type === "choice") return say(wordsOf(text));
      if (DAY.test(text)) return day.format(new Date(text));
      return MOMENT.test(text) ? moment.format(new Date(text)) : text;
    };
    const write = (value: unknown, type = "", currency = ""): string => {
      if (value === null || value === undefined) return "";
      if (typeof value === "boolean") return value ? yes : no;
      if (typeof value === "number")
        return isCurrency(currency)
          ? value.toLocaleString(locale, { style: "currency", currency })
          : number.format(value);
      if (value instanceof Date) return moment.format(value);
      if (Array.isArray(value)) return value.map((one) => write(one)).join(", ");
      if (typeof value === "object")
        return Object.entries(value)
          .map(([name, inner]) => `${wordsOf(name)}: ${write(inner)}`)
          .join(", ");
      return ofText(String(value), type);
    };
    return write;
  }, [locale, yes, no, say, timeZone]);
}
