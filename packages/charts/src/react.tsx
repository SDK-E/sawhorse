import { useState } from "react";
import { EmptyState, Table, useLanguage, useSay, useWriter } from "sawhorse/react";
import { Plot, type Drawing } from "./draw.tsx";
import { writerOf } from "./period.ts";
import { shapeOf, stacksOf, ticksOf, type FieldLike, type Given, type Series } from "./shape.ts";
import { STYLE } from "./style.ts";

export interface TotalProps {
  /** What `useGroups` gives. */
  of: Given;
  /** Which number: one of `sum`, or `"count"`. Left out: the first of `sum`, and without one the count. */
  value?: string;
  /** What it says above it. Left out: the label of the field. */
  title?: string;
}
export interface ChartProps extends TotalProps {
  /** Over time. Left out: columns, and a line when they would be more than 40. */
  as?: "columns" | "line";
  /** The first and the last period, also when nothing happened in them: `"2027-01"`, `"2027-01-31"`. */
  from?: string;
  to?: string;
  /** So many kinds have a bar of their own, the smaller ones are one together. Left out: 12. */
  most?: number;
  /** A color of your own for a kind: `{ book: "#257de0" }`. */
  colors?: Readonly<Record<string, string>>;
}

const Looks = () => (
  <style href="sawhorse-charts" precedence="default">
    {STYLE}
  </style>
);

/** Which number is meant, and what people call it. */
function meant({ of, value = of.sum[0] ?? "count", title }: TotalProps) {
  const field = of.of.fields?.find(({ name }) => name === value);
  return { value, field, title: title ?? field?.label ?? of.of.title ?? of.of.name };
}

/** Dollars and yen never stand in one chart: what is asked by currency falls apart into one for each. */
function inCurrencies(of: Given, field: FieldLike | undefined): { of: Given; currency: string }[] {
  const { currency = "" } = field ?? {};
  if (!of.by.includes(currency)) return [{ of, currency }];
  const by = of.by.filter((one) => one !== currency);
  const inIt = (group: object) => String((group as Record<string, unknown>)[currency] ?? "");
  return [...new Set(of.groups.map(inIt))].toSorted().map((one) => ({
    currency: one,
    of: { ...of, by, groups: of.groups.filter((group) => inIt(group) === one) },
  }));
}

/** Writes the numbers of a chart, in full and short. */
function useNumbers(field: FieldLike | undefined, currency: string) {
  const write = useWriter();
  const language = useLanguage();
  const money = /^[A-Z]{3}$/.test(currency) && { style: "currency" as const, currency };
  const brief = (value: number): string =>
    value.toLocaleString(language, {
      ...money,
      maximumFractionDigits: Number.isInteger(value) || Math.abs(value) >= 1000 ? 1 : 2,
      minimumFractionDigits: 0,
      notation: Math.abs(value) >= 10_000 ? "compact" : "standard",
    });
  return { brief, write: (value: number) => write(value, field?.type, currency) };
}

/** Everything as a table, for who would rather read, or can't see. */
function AsTable({ title, head, ...drawing }: Drawing & { title: string; head: string }) {
  const { shape, write, whole } = drawing;
  const columns = [
    { id: "what", label: head, render: ({ at }: { at: number }) => whole(at) },
    ...shape.series.map(({ key, label, values }) => ({
      id: `of-${key}`,
      label: label || title,
      render: ({ at }: { at: number }) => write(values[at]!),
    })),
  ];
  return (
    <Table
      label={title}
      rows={shape.slots.map(({ key }, at) => ({ id: key, at }))}
      columns={columns}
    />
  );
}

const Legend = ({
  series,
  color,
  line,
}: Pick<Drawing, "color"> & { series: Series[]; line: boolean }) => (
  <ul className="c-legend" data-line={line}>
    {series.map((one) => (
      <li key={one.key}>
        <i style={{ "--color": color(one) } as object} />
        {one.label}
      </li>
    ))}
  </ul>
);

/** The shape of a chart with all its words in the language of the page. */
function useDrawing(props: ChartProps, currency: string): Drawing {
  const { of, colors = {} } = props;
  const { value, field } = meant(props);
  const [say, write, language] = [useSay(), useWriter(), useLanguage()];
  const numbers = useNumbers(field, currency);
  const [at, point] = useState<number>();
  const words = {
    language,
    other: say("Other"),
    none: say("None"),
    write: (one: unknown, its?: FieldLike) => write(one, its?.type),
  };
  const shape = shapeOf(of, { ...props, value, words });
  const isWhole = value === "count";
  const isStacked = !isLine(props, shape.slots.length) || !shape.isTime;
  const ticks = ticksOf(
    isStacked ? stacksOf(shape) : shape.series.flatMap((one) => one.values),
    isWhole,
  );
  const period = writerOf(language);
  const key = (place: number) => shape.slots[place]!.key;
  return {
    ...numbers,
    shape,
    // Bars have no numbers at the side, so the longest may be as long as there is room.
    ticks: shape.isTime
      ? ticks
      : [Math.min(0, ...stacksOf(shape)), Math.max(0, ...stacksOf(shape)) || 1],
    color: (one) =>
      colors[one.key] ?? (shape.series.length === 1 ? "var(--s-accent)" : `var(--c-${one.color})`),
    short: (place, before) =>
      period.short(key(place), before === undefined ? undefined : key(before)),
    whole: (place) => (shape.isTime ? period.whole(key(place)) : shape.slots[place]!.label),
    at,
    point,
  };
}
const isLine = ({ as }: ChartProps, slots: number): boolean =>
  as === undefined ? slots > 40 : as === "line";

function One({ currency, ...props }: ChartProps & { currency: string }) {
  const say = useSay();
  const drawing = useDrawing(props, currency);
  const [isTable, setIsTable] = useState(false);
  const { of } = props;
  const { title } = meant(props);
  const { series, slots, isTime } = drawing.shape;
  const line = isTime && isLine(props, slots.length);
  const head = of.of.fields?.find(({ name }) => name === of.by[0]?.split(":")[0])?.label ?? "";
  const isEmpty = slots.length === 0;
  return (
    <figure className="c-chart" data-loading={of.loading === true}>
      <figcaption className="c-head">
        <strong>{title}</strong>
        {!isEmpty && (
          <button type="button" aria-pressed={isTable} onClick={() => setIsTable(!isTable)}>
            {say(isTable ? "As a chart" : "As a table")}
          </button>
        )}
      </figcaption>
      {series.length > 1 && !isTable && <Legend {...{ series, line }} color={drawing.color} />}
      {isEmpty && <EmptyState title={say("Nothing here yet")} loading={of.loading === true} />}
      {!isEmpty &&
        (isTable ? (
          <AsTable {...drawing} {...{ title, head }} />
        ) : (
          <Plot {...drawing} name={title} line={line} />
        ))}
    </figure>
  );
}

/** Counts and sums as a chart: over time when they are asked by day, week, month, quarter or year, else a bar for each kind. */
export function Chart(props: ChartProps) {
  const say = useSay();
  const { of } = props;
  if (of.error)
    return <EmptyState title={say("This can't be shown")} description={of.error.message} />;
  const { field } = meant(props);
  const all = inCurrencies(of, field);
  return (
    <>
      <Looks />
      {(all.length ? all : [{ of, currency: "" }]).map((one) => (
        <One key={one.currency} {...props} {...one} />
      ))}
    </>
  );
}

/** One number, large: the sum of all groups. */
export function Total(props: TotalProps) {
  const { value, field, title } = meant(props);
  const all = inCurrencies(props.of, field);
  return (
    <p className="c-total" data-loading={props.of.loading}>
      <Looks />
      {title}
      {all.map(({ of, currency }) => (
        <Amount key={currency} {...{ field, currency }} value={sum(of.groups, value)} />
      ))}
    </p>
  );
}
const sum = (groups: readonly object[], value: string): number =>
  groups.reduce((all, group) => all + Number((group as Record<string, unknown>)[value] ?? 0), 0);
function Amount({
  value,
  field,
  currency,
}: {
  value: number;
  field: FieldLike | undefined;
  currency: string;
}) {
  return <b>{useNumbers(field, currency).write(value)}</b>;
}
