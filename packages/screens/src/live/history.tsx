import { useEffect, useState, type ReactNode } from "react";
import { useLocale } from "react-aria-components";
import { List, ListItem } from "../list.tsx";
import { isCurrency, useWriter, wordsOf, type FieldInfo } from "../values.ts";
import { useAsk } from "./client.ts";
import { watch } from "./list.ts";

export interface HistoryProps {
  /** The model. */
  of: { name: string; title?: string; fields?: readonly FieldInfo[] };
  id: string;
  /** What to call who did it: `(by) => names[by]`. It gets null for the project itself. */
  who?: (by: string | null) => ReactNode;
}
type Values = Readonly<Record<string, unknown>>;
interface Version {
  at: string;
  by: string | null;
  action: string;
  before: Values | null;
  after: Values | null;
}
/** These hold the number of something: it is said that they changed, not from what to what. */
const NUMBERS = new Set(["link", "person", "file", "image"]);

/** What became of a record, the newest first. Only who may change it gets to see that. */
export function History({ of: { name, title = name, fields = [] }, id, who }: HistoryProps) {
  const [times, setTimes] = useState(0);
  useEffect(() => watch(name, () => setTimes((n) => n + 1)), [name]);
  const path = `/api/models/${name}/${id}/history`;
  const all = useAsk<Version[]>(times ? `${path}?${times}` : path) ?? [];
  const write = useWriter();
  const arrow = useLocale().direction === "rtl" ? "←" : "→";
  const said = ({ before, after }: Version): string => {
    const now = { ...before, ...after } as Values;
    return fields
      .filter((field) => field.name in now)
      .map((field) => {
        const { name: key, label, type, currency = "" } = field;
        if (NUMBERS.has(type)) return label;
        const money = isCurrency(currency) ? currency : undefined;
        const [was, is] = [before, after].map((one) => write(one?.[key], type, money) || "–");
        return `${label}: ${before && after ? `${was} ${arrow} ${is}` : after ? is : was}`;
      })
      .join(" · ");
  };
  return (
    <List label={title}>
      {all.map((one, at) => (
        <ListItem
          key={all.length - at}
          id={`${all.length - at}`}
          title={wordsOf(one.action)}
          description={said(one)}
          value={who?.(one.by)}
          date={write(one.at)}
        />
      ))}
    </List>
  );
}
