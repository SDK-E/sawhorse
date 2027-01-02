import { useEffect, useState, type ComponentType } from "react";
import { Button } from "../button.tsx";
import { TextField } from "../fields.tsx";
import { Column } from "../layout.tsx";
import { Sheet } from "../overlay.tsx";
import { useSay, useTheme } from "../provider.tsx";
import { LongSelect, type Option } from "../select.tsx";
import { choicesOf, type FieldInfo } from "../values.ts";
import { FieldOf, useRecords } from "./form.tsx";

type By = Readonly<Record<string, unknown>>;
export interface FiltersProps {
  of: {
    of: { fields?: readonly FieldInfo[] };
    filters?: By;
    filter?: (by: By) => void;
    where?: object;
  };
  /** The names of the fields, in the order in which they stand there. */
  by: readonly string[];
}
interface FilterProps {
  field: FieldInfo;
  value: unknown;
  onChange: (value: unknown) => void;
}
const PAUSE = 250;
const ALL = "*";

/** More fields than this don't stand above a list: a list is what one came for. */
const MOST = 4;
const isText = ({ type }: FieldInfo): boolean => type === "text" || type === "longText";

/** Fields above a list, by which one finds some of it. What the page has decided itself isn't asked. */
export function Filters({ of, by }: FiltersProps) {
  const { filters = {}, filter, where = {} } = of;
  const [open, setOpen] = useState(false);
  const { strings } = useTheme();
  const fields = by
    .filter((name) => !(name in where))
    .flatMap((name) => of.of.fields?.find((field) => field.name === name) ?? []);
  const ends = fields.reduce((sum, { type }) => sum + (PARTS[type] === Between ? 2 : 1), 0);
  const inside = ends > MOST ? fields.filter((field) => !isText(field)) : [];
  const draw = (some: readonly FieldInfo[]) =>
    some.map((field) => {
      const Part = PARTS[field.type] ?? Chosen;
      const change = (value: unknown) => {
        const { [field.name]: _, ...others } = filters;
        filter?.(value === undefined ? others : { ...others, [field.name]: value });
      };
      return <Part key={field.name} field={field} value={filters[field.name]} onChange={change} />;
    });
  const used = inside.filter(({ name }) => name in filters).length;
  return (
    <div className="s-filters" role="search">
      {draw(fields.filter((field) => !inside.includes(field)))}
      {inside.length > 0 && (
        <Button variant="ghost" onPress={() => setOpen(true)}>
          {used > 0 ? `${strings.filter} (${used})` : strings.filter}
        </Button>
      )}
      <Sheet open={open} title={strings.filter} onClose={() => setOpen(false)}>
        <Column>{draw(inside)}</Column>
      </Sheet>
    </div>
  );
}

/** What is typed counts once the hand rests. */
function Typed({ field, value, onChange }: FilterProps) {
  const { has = "" } = (value ?? {}) as { has?: string };
  const [text, setText] = useState<string>();
  useEffect(() => {
    if (text === undefined) return;
    const clock = setTimeout(() => onChange(text.trim() ? { has: text.trim() } : undefined), PAUSE);
    return () => clearTimeout(clock);
  }, [text]);
  return (
    <TextField label={useSay()(field.label)} type="search" value={text ?? has} onChange={setText} />
  );
}

interface ChooseProps extends FilterProps {
  options: readonly Option[];
}
/** One of them, or all. */
function Choose({ field, value, onChange, options }: ChooseProps) {
  const { strings } = useTheme();
  return (
    <LongSelect
      label={useSay()(field.label)}
      options={[{ value: ALL, label: strings.all }, ...options]}
      value={String(value ?? ALL)}
      onChange={(one) => onChange(one === ALL ? undefined : one)}
    />
  );
}
const Chosen = (props: FilterProps) => (
  <Choose {...props} options={choicesOf(props.field, useSay())} />
);
const Linked = (props: FilterProps) => (
  <Choose {...props} options={useRecords(props.field.link ?? "")} />
);
function YesOrNo({ onChange, ...props }: FilterProps) {
  const { yes, no } = useTheme().strings;
  const options = [
    { value: "true", label: yes },
    { value: "false", label: no },
  ];
  const change = (one: unknown) => onChange(one === undefined ? one : one === "true");
  return <Choose {...props} options={options} onChange={change} />;
}

/** From one day or number to another. Either may be left out. */
function Between({ field, value, onChange }: FilterProps) {
  const { strings } = useTheme();
  const say = useSay();
  const both = (value ?? {}) as { from?: unknown; to?: unknown };
  return (["from", "to"] as const).map((end) => (
    <FieldOf
      key={end}
      field={{ ...field, label: `${say(field.label)}, ${strings[end]}`, optional: true }}
      value={both[end]}
      error={undefined}
      onChange={(now) => {
        const { [end]: _, ...other } = both;
        const next =
          now === null || now === "" || now === undefined ? other : { ...other, [end]: now };
        onChange(Object.keys(next).length > 0 ? next : undefined);
      }}
    />
  ));
}

const PARTS: Record<string, ComponentType<FilterProps>> = {
  text: Typed,
  longText: Typed,
  boolean: YesOrNo,
  link: Linked,
  date: Between,
  number: Between,
  money: Between,
};
