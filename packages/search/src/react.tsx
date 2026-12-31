import { useEffect, useState } from "react";
import { EmptyState, List, ListItem, Section, TextField, useAsk } from "sawhorse/react";
import type { Found } from "./find.ts";

export interface SearchBoxProps {
  /** What stands above it: "Search". */
  label?: string;
  /** Only in these models: `["note"]`. */
  in?: readonly string[];
  /** Where a record leads, when `search({ pages })` doesn't say it. */
  href?: (found: Found) => string | undefined;
}
const PAUSE = 150;

/** A field to type in, and under it what fits, by kind. */
export function SearchBox({ label = "Search", in: only, href }: SearchBoxProps) {
  const [typed, setTyped] = useState("");
  const [text, setText] = useState("");
  useEffect(() => {
    const clock = setTimeout(() => setText(typed.trim()), PAUSE);
    return () => clearTimeout(clock);
  }, [typed]);
  const asks = new URLSearchParams({ text, ...(only && { in: only.join(",") }) });
  const found = useAsk<Found[]>(`/api/search?${asks}`) ?? [];
  const kinds = [...Map.groupBy(found, ({ kind }) => kind)];
  return (
    <>
      <TextField label={label} type="search" value={typed} onChange={setTyped} />
      {typed &&
        kinds.map(([kind, some]) => (
          <Section key={kind} title={kind}>
            <List label={kind}>
              {some.map((one) => (
                <ListItem
                  key={one.id}
                  title={one.title}
                  description={one.text}
                  href={href?.(one) ?? one.address ?? ""}
                />
              ))}
            </List>
          </Section>
        ))}
      {text && typed.trim() === text && found.length === 0 && <EmptyState title="Nothing found." />}
    </>
  );
}
