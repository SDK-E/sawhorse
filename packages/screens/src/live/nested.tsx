import { useRef, type ComponentType, type ReactNode } from "react";
import { Button } from "../button.tsx";
import { TextField } from "../fields.tsx";
import { Card, Column, Row } from "../layout.tsx";
import { useSay, useTheme } from "../provider.tsx";
import { Select } from "../select.tsx";
import { StatusText } from "../status.tsx";
import { choicesOf, type FieldInfo, type FieldProps } from "../values.ts";
import { FieldOf, RecordField } from "./form.tsx";

/** What is wrong with one of them stands under all: it says itself which one it means. */
const Wrong = ({ error }: { error: string | undefined }) => (
  <StatusText status={error && { text: error, urgent: true }} />
);

/** What belongs together, under its name. */
const Together = ({ label, children }: { label: string; children: ReactNode }) => (
  <div role="group" aria-label={label} className="s-field">
    <span className="react-aria-Label">{label}</span>
    <Column>{children}</Column>
  </div>
);

/** A file arrives after other fields have changed: each change begins with what is there then. */
function useNewest<T>(value: T, onChange: (value: T) => void) {
  const newest = useRef(value);
  newest.current = value;
  return (change: (now: T) => T) => onChange((newest.current = change(newest.current)));
}

/** Several that belong together. */
export function Group({ field: { label, fields = [] }, value, error, onChange }: FieldProps) {
  const all = (value ?? {}) as Record<string, unknown>;
  const change = useNewest(all, onChange);
  return (
    <Together label={label}>
      {fields.map((one) => (
        <FieldOf
          key={one.name}
          field={one}
          value={all[one.name]}
          error={undefined}
          onChange={(now) => change((before) => ({ ...before, [one.name]: now }))}
        />
      ))}
      <Wrong error={error} />
    </Together>
  );
}

const startOf = (field: FieldInfo): unknown => {
  const { type, fields = [] } = field;
  if (field.default !== undefined) return field.default;
  if (type === "list") return [];
  if (type === "boolean") return false;
  return field.fields && Object.fromEntries(fields.map((one) => [one.name, startOf(one)]));
};

/** Lines one can add, change, move up and take out. */
export function Lines({
  field: { label: title, fields = [] },
  value,
  error,
  onChange,
}: FieldProps) {
  const { strings } = useTheme();
  const all = (value ?? []) as unknown[];
  const change = useNewest(all, onChange);
  const button = (label: string, now: unknown[]) => (
    <Button variant="ghost" onPress={() => onChange(now)}>
      {label}
    </Button>
  );
  return (
    <Together label={title}>
      {all.map((one, at) => (
        <Card key={at}>
          <FieldOf
            field={{ ...fields[0]!, label: strings.line(at + 1) }}
            value={one}
            error={undefined}
            onChange={(now) => change((before) => (at in before ? before.with(at, now) : before))}
          />
          <Row>
            {at > 0 && button(strings.moveUp, all.with(at, all[at - 1]).with(at - 1, one))}
            {button(strings.takeOut, all.toSpliced(at, 1))}
          </Row>
        </Card>
      ))}
      <Wrong error={error} />
      {button(strings.addLine, [...all, startOf(fields[0]!)])}
    </Together>
  );
}

const Several = ({ field, value, error, onChange }: FieldProps) => (
  <Select
    multiple
    {...{ label: field.label, error, onChange, value: (value ?? []) as string[] }}
    options={choicesOf(field.fields![0]!, useSay())}
  />
);

const same = (text: string): string => text;
/** A field of the browser with its own way to pick. */
const native =
  (type: "time" | "color" | "datetime-local", read = same, write = same) =>
  ({ field: { label, optional }, value, error, onChange }: FieldProps) => (
    <TextField
      {...{ label, error, type, required: !optional }}
      value={value ? write(value as string) : ""}
      onChange={(text) => onChange(text ? read(text) : undefined)}
    />
  );
/** A moment is typed as one's own clock shows it, and kept as what it is everywhere. */
const local = (moment: string): string => {
  const at = new Date(moment);
  return new Date(at.getTime() - at.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
};
const PARTS: Record<string, ComponentType<FieldProps>> = {
  link: RecordField,
  clock: native("time"),
  color: native("color"),
  time: native("datetime-local", (text) => new Date(text).toISOString(), local),
};

/** The part for what is more than one value, or has a way of its own to be picked. */
export function partFor({ type, fields }: FieldInfo): ComponentType<FieldProps> | undefined {
  if (type !== "list" || !fields) return fields ? Group : PARTS[type];
  return fields[0]?.options ? Several : Lines;
}
