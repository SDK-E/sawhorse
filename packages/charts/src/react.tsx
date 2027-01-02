import { useState } from "react";
import { EmptyState, Table, useRegion, useSay, useWriter } from "sawhorse/react";
import { Plot, type Drawing, type Limit } from "./draw.tsx";
import { writerOf } from "./period.ts";
import {
  fieldOf,
  joined,
  sumIn,
  shapeOf,
  stacksOf,
  ticksOf,
  usualOf,
  type FieldLike,
  type Given,
  type Group,
} from "./shape.ts";
import { STYLE } from "./style.ts";

export interface TotalProps {
  /** What `useGroups` gives. */
  of: Given;
  /** Which number: one of `sum` or of `spread`, or `"count"`. Left out: the first of them, and without one the count. */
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
  /** Lines across a chart over time, each with its words: `[{ value: 34, label: "Too hot" }]`. */
  limits?: readonly Limit[];
  /** A color of your own for a kind: `{ book: "#257de0" }`. */
  colors?: Readonly<Record<string, string>>;
}

const Looks = () => (
  <style href="sawhorse-charts" precedence="default">
    {STYLE}
  </style>
);

/** Which number is meant, and what people call it. */
function meant({ of, value = usualOf(of), title }: TotalProps) {
  const field = fieldOf(of, value);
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
  const language = useRegion();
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
function AsTable({ title, of, ...drawing }: Drawing & { title: string; of: Given }) {
  const { shape, tell, whole } = drawing;
  const columns = [
    {
      id: "what",
      label: fieldOf(of, of.by[0])?.label ?? "",
      render: ({ at }: { at: number }) => whole(at),
    },
    ...shape.series.map((one) => ({
      id: `of-${one.key}`,
      label: one.label || title,
      render: ({ at }: { at: number }) => tell(one, at),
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

const Legend = ({ shape, color, line }: Drawing) => (
  <ul className="c-legend" data-line={line}>
    {shape.series.map((one) => (
      <li key={one.key}>
        <i style={{ "--color": color(one) } as object} />
        {one.label}
      </li>
    ))}
  </ul>
);

/** The shape of a chart with all its words in the language of the page. */
function useDrawing(props: ChartProps, currency: string): Drawing {
  const { of, colors = {}, limits = [] } = props;
  const { value, field } = meant(props);
  const [say, write, language] = [useSay(), useWriter(), useRegion()];
  const numbers = useNumbers(field, currency);
  const [at, point] = useState<number>();
  const words = {
    language,
    other: say("Other"),
    none: say("None"),
    write: (one: unknown, its?: FieldLike) => write(one, its?.type),
  };
  const shape = shapeOf(of, { ...props, value, words });
  const { isTime, isMeasured, slots } = shape;
  const line = isTime && (isMeasured || (props.as ? props.as === "line" : slots.length > 40));
  const drawn = line
    ? shape.series.flatMap(({ values, spans }) => spans?.flat() ?? values)
    : stacksOf(shape);
  const ticks = ticksOf(
    [...drawn, ...limits.map((one) => one.value)],
    value === "count",
    line && isMeasured ? [] : [0],
  );
  const period = writerOf(language);
  const key = (place: number) => shape.slots[place]!.key;
  return {
    ...numbers,
    shape,
    line,
    limits: limits.map((one) => ({ ...one, label: `${one.label}: ${numbers.brief(one.value)}` })),
    tell: ({ values, spans }, place) => {
      const [low, high] = spans?.[place] ?? [];
      const number = numbers.write(values[place]!);
      if (Number.isNaN(values[place])) return "–";
      return low === high ? number : `${number} (${numbers.write(low!)} – ${numbers.write(high!)})`;
    },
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

const aboutOf = (isWhole: boolean) => (isWhole ? "Average (lowest – highest)" : "Average");
function One({ currency, ...props }: ChartProps & { currency: string }) {
  const say = useSay();
  const drawing = useDrawing(props, currency);
  const [isTable, setIsTable] = useState(false);
  const { of } = props;
  const { title } = meant(props);
  const { series, slots, isTime, isMeasured } = drawing.shape;
  return (
    <figure className="c-chart" data-loading={of.loading === true}>
      <figcaption className="c-head">
        <strong>{title}</strong>
        {slots.length > 0 && (
          <button type="button" aria-pressed={isTable} onClick={() => setIsTable(!isTable)}>
            {say(isTable ? "As a chart" : "As a table")}
          </button>
        )}
      </figcaption>
      {isMeasured && <small>{say(aboutOf(isTime || isTable))}</small>}
      {isTable && drawing.limits.map(({ label }) => <small key={label}>{label}</small>)}
      {series.length > 1 && !isTable && <Legend {...drawing} />}
      {slots.length === 0 && (
        <EmptyState title={say("Nothing here yet")} loading={of.loading === true} />
      )}
      {slots.length > 0 &&
        (isTable ? (
          <AsTable {...drawing} {...{ title, of }} />
        ) : (
          <Plot {...drawing} name={title} />
        ))}
    </figure>
  );
}

const NO_SUM = "Averages don't add up. Ask by one field, or by a time and one field.";
/** Counts and sums as a chart: over time when they are asked by day, week, month, quarter or year, else a bar for each kind. */
export function Chart(props: ChartProps) {
  const say = useSay();
  const { of } = props;
  const { field, value } = meant(props);
  const [first = "", second] = of.by;
  const isNoSum = second && of.spread?.includes(value) && !first.includes(":");
  const wrong = of.error?.message ?? (isNoSum ? NO_SUM : undefined);
  if (wrong) return <EmptyState title={say("This can't be shown")} description={wrong} />;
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

/** One number, large: the sum of all groups, or their average. */
export function Total(props: TotalProps) {
  const { value, field, title } = meant(props);
  const write = useWriter();
  const all = inCurrencies(props.of, field).map(({ of, currency }) => {
    const groups = of.groups as readonly Group[];
    return { currency, much: joined(groups, value)?.average ?? sumIn(groups, value) };
  });
  return (
    <p className="c-total" data-loading={props.of.loading}>
      <Looks />
      {title}
      {all.map(({ currency, much }) => (
        <b key={currency}>{write(much, field?.type, currency)}</b>
      ))}
    </p>
  );
}
