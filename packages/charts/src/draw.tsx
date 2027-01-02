import type { CSSProperties, KeyboardEvent, PointerEvent, ReactNode } from "react";
import { wordedOf } from "./period.ts";
import { piecesOf, type Series, type Shape } from "./shape.ts";

/** A number that means something: where it gets too hot, what one wants to sell. */
export interface Limit {
  value: number;
  label: string;
}

/** What every kind of chart is drawn from. */
export interface Drawing {
  shape: Shape;
  ticks: readonly number[];
  color: (one: Series) => string;
  /** A number as people read it, and short at the side. */
  write: (value: number) => string;
  brief: (value: number) => string;
  /** The number of a series in a place, with the lowest and the highest where they are known. */
  tell: (one: Series, at: number) => string;
  limits: readonly Limit[];
  line: boolean;
  /** What stands under the place `at`, line by line, and whole beside its numbers. */
  short: (at: number, before?: number) => readonly string[];
  whole: (at: number) => string;
  /** The place somebody points at. */
  at: number | undefined;
  point: (at: number | undefined) => void;
}

const colored = (color: string, more: CSSProperties = {}): CSSProperties =>
  ({ "--color": color, ...more }) as CSSProperties;
/** Where a number stands between the lowest and the highest, in hundredths. */
const placeOf = (ticks: readonly number[], value: number): number =>
  ((value - ticks[0]!) / (ticks.at(-1)! - ticks[0]!)) * 100;
/** The middle of a place along the chart. */
const middleOf = (at: number, { shape }: Drawing): number =>
  ((at + 0.5) / shape.slots.length) * 100;

/** One place: its parts on top of each other, those below nothing the other way. */
function Stack({ at, lies = false, ...drawing }: Drawing & { at: number; lies?: boolean }) {
  const { shape, ticks, color } = drawing;
  const ends = { up: 0, down: 0 };
  const parts = shape.series
    .map((one) => ({ one, value: one.values[at]! }))
    .filter(({ value }) => value !== 0)
    .map(({ one, value }) => {
      const way = value > 0 ? "up" : "down";
      const from = ends[way];
      ends[way] += value;
      const [low, high] = [from, ends[way]].toSorted((a, b) => a - b) as [number, number];
      return { one, way, low: placeOf(ticks, low), high: placeOf(ticks, high), to: ends[way] };
    });
  return parts.map(({ one, way, low, high, to }) => {
    const isEnd = to === ends[way as "up" | "down"];
    // Between two parts there is a line of nothing.
    const long = `max(1px, calc(${high - low}% - ${isEnd ? 0 : 2}px))`;
    const style = lies
      ? { insetInlineStart: `${low}%`, width: long }
      : { bottom: `${low}%`, height: long };
    return (
      <i
        key={one.key}
        className="c-part"
        data-end={isEnd ? way : undefined}
        style={colored(color(one), style)}
      />
    );
  });
}

/** All numbers of the place somebody points at, on the side with more room. */
export function Said({ at, ...drawing }: Drawing) {
  const { shape, color, tell, whole } = drawing;
  if (at === undefined || !shape.slots[at]) return null;
  const middle = middleOf(at, drawing as Drawing);
  const style: CSSProperties = !shape.isTime
    ? { insetInlineEnd: 0, top: `${((at + 1) / shape.slots.length) * 100}%` }
    : middle < 50
      ? { insetInlineStart: `calc(${middle}% + 16px)` }
      : { insetInlineEnd: `calc(${100 - middle}% + 16px)` };
  const all = shape.series.filter(({ values }) => shape.series.length < 2 || values[at] !== 0);
  return (
    <div className="c-said" role="status" style={style}>
      {whole(at)}
      <table>
        <tbody>
          {all.map((one) => (
            <tr key={one.key}>
              <td>
                <i style={colored(color(one))} />
                {one.label}
              </td>
              <td>{tell(one, at)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Columns(drawing: Drawing) {
  return (
    <div className="c-slots">
      {drawing.shape.slots.map(({ key }, at) => (
        <div key={key} data-here={at === drawing.at}>
          <Stack {...drawing} at={at} />
        </div>
      ))}
    </div>
  );
}

/** One series as a line, with a hole where nothing was measured, and what is filled: from its lowest to its highest, or down to nothing. */
function pathsOf({ values, spans }: Series, drawing: Drawing): { path: string; band: string } {
  const pathOf = (places: readonly number[], height: (at: number) => number, begin = "M") =>
    places
      .map((x) => `L${middleOf(x, drawing)} ${100 - placeOf(drawing.ticks, height(x))}`)
      .join("")
      .replace("L", begin);
  const pieces = piecesOf(values);
  const high = (x: number) => spans?.[x]![1] ?? values[x]!;
  const low = (x: number) => spans?.[x]![0] ?? 0;
  const band = pieces.map((its) => `${pathOf(its, high)}${pathOf(its.toReversed(), low, "L")}Z`);
  // One that stands alone is a dot.
  const path = pieces.map((its) => pathOf([...its, its.at(-1)!], (x) => values[x]!));
  return { path: path.join(""), band: band.join("") };
}

function Lines(drawing: Drawing) {
  const { shape, ticks, color, at } = drawing;
  const { series } = shape;
  return (
    <>
      <svg className="c-lines" viewBox="0 0 100 100" preserveAspectRatio="none">
        {series.map((one) => {
          const { path, band } = pathsOf(one, drawing);
          return (
            <g key={one.key} style={colored(color(one))}>
              {(one.spans || series.length === 1) && <path data-wash d={band} />}
              <path d={path} />
            </g>
          );
        })}
      </svg>
      {at !== undefined && (
        <i className="c-cross" style={{ insetInlineStart: `${middleOf(at, drawing)}%` }} />
      )}
      {series.map((one) => {
        const dot = at ?? one.values.findLastIndex((value) => !Number.isNaN(value));
        const bottom = placeOf(ticks, one.values[dot] ?? NaN);
        const style = { insetInlineStart: `${middleOf(dot, drawing)}%`, bottom: `${bottom}%` };
        if (Number.isNaN(bottom)) return null;
        return <i key={one.key} className="c-dot" style={colored(color(one), style)} />;
      })}
    </>
  );
}

/** Words under the chart: as many as fit, half of them on a phone. */
function Along(drawing: Drawing) {
  const { shape, short } = drawing;
  const isLong = (short(0, 0)[0] ?? "").length > 4;
  const keys = shape.slots.map(({ key }) => key);
  const shown = wordedOf(keys, isLong ? 9 : 13);
  const isMany = shown.length > (isLong ? 4 : 6);
  return (
    <div className="c-along">
      {shown.map((at, place) => {
        const isSecond = isMany && place % 2 === 1;
        // The year stands again at the first word a phone shows of it.
        const before = shown[place - (isSecond || !isMany ? 1 : 2)];
        const [first, second] = short(at, before);
        return (
          <span
            key={shape.slots[at]!.key}
            data-second={isSecond}
            style={{ insetInlineStart: `${middleOf(at, drawing)}%` }}
          >
            {first}
            {second && <br />}
            {second && <small>{second}</small>}
          </span>
        );
      })}
    </div>
  );
}

/** Over time: numbers at the side, and as columns or as lines. */
function Time(drawing: Drawing) {
  const { line, shape, ticks, brief, limits, point } = drawing;
  const move = ({ currentTarget, clientX }: PointerEvent<HTMLElement>) => {
    const { left, width } = currentTarget.getBoundingClientRect();
    const part = (clientX - left) / width;
    const isBack = getComputedStyle(currentTarget).direction === "rtl";
    const at = Math.floor((isBack ? 1 - part : part) * shape.slots.length);
    point(Math.min(Math.max(at, 0), shape.slots.length - 1));
  };
  return (
    <div className="c-time">
      <div className="c-side" aria-hidden>
        {ticks.map((tick) => (
          <span key={tick}>{brief(tick)}</span>
        ))}
      </div>
      <div className="c-field" onPointerMove={move} onPointerDown={move}>
        {ticks.map((tick) => (
          <div
            key={tick}
            className="c-grid"
            data-nothing={tick === 0}
            style={{ bottom: `${placeOf(ticks, tick)}%` }}
          />
        ))}
        {line ? <Lines {...drawing} /> : <Columns {...drawing} />}
        {limits.map(({ value, label }) => (
          <div key={label} className="c-limit" style={{ bottom: `${placeOf(ticks, value)}%` }}>
            <span>{label}</span>
          </div>
        ))}
        <Said {...drawing} />
      </div>
      <Along {...drawing} />
    </div>
  );
}

/** By kind: a bar for each, with its name before and its number behind it. */
function Rows(drawing: Drawing) {
  const { shape, write, point } = drawing;
  return (
    <div className="c-rows">
      {shape.slots.map(({ key, label }, at) => (
        <div key={key} onPointerEnter={() => point(at)}>
          <span className="c-name">{label}</span>
          <div className="c-row">
            <div>
              <Stack {...drawing} at={at} lies />
            </div>
            <span className="c-much">
              {write(shape.series.reduce((sum, { values }) => sum + values[at]!, 0))}
            </span>
          </div>
        </div>
      ))}
      {(shape.series.length > 1 || shape.isMeasured) && <Said {...drawing} />}
    </div>
  );
}

/** The drawing itself, and what happens when somebody points at it or goes through it with the arrows. */
export function Plot({ name, ...drawing }: Drawing & { name: string }): ReactNode {
  const { shape, at, point } = drawing;
  const go = (event: KeyboardEvent) => {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
    if (event.key === "Escape") point(undefined);
    if (!step) return;
    event.preventDefault();
    const next = at === undefined ? (step > 0 ? 0 : shape.slots.length - 1) : at + step;
    point(Math.min(Math.max(next, 0), shape.slots.length - 1));
  };
  const leave = () => point(undefined);
  return (
    <div
      className="c-plot"
      role="group"
      aria-label={name}
      tabIndex={0}
      onKeyDown={go}
      onBlur={leave}
      onPointerLeave={leave}
    >
      {shape.isTime ? <Time {...drawing} /> : <Rows {...drawing} />}
    </div>
  );
}
