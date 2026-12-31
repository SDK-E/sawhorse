import { Button, Table } from "@sdk-e/sawhorse-screens";
import { useState } from "react";

const css = `
.bars{display:flex;gap:6px;height:210px;margin-top:18px}
.bars button{flex:1;min-width:0;display:grid;grid-template:auto minmax(0,1fr) auto/100%;gap:6px;align-items:end;text-align:center}
.bars i{height:var(--part);background:color-mix(in srgb,var(--s-text-color) 16%,var(--s-background))}
.bars b{font-weight:inherit;font-size:var(--s-small);visibility:hidden;white-space:nowrap}
.bars small{overflow:hidden;text-overflow:ellipsis}
.bars [aria-pressed=true] i{background:var(--s-accent)}
.bars [aria-pressed=true] b{visibility:visible}
.bars [data-later=true] i{background:none;border:1.5px dashed var(--s-outline)}
[data-large] .bars{height:auto;flex-direction:column}
[data-large] .bars button{display:block;text-align:start}
[data-large] .bars i{display:block;height:14px;width:var(--part)}
[data-large] .bars b{visibility:visible}
.shares{display:flex;gap:2px}
.shares>*{min-width:92px;flex-basis:0;line-height:1.25}
.shares i{display:block;height:20px;margin-bottom:13px;background:var(--s-border)}
.shares>:nth-child(1) i{background:var(--s-accent)}
.shares>:nth-child(2) i{background:var(--s-outline)}
.shares b{display:block;font-weight:inherit;font-size:var(--s-large)}
[data-large] .shares{flex-direction:column;gap:16px}`;
const Css = () => (
  <style href="bar-chart" precedence="default">
    {css}
  </style>
);

export interface Bar {
  id: string;
  /** `null` is a hole: not known. */
  value: number | null;
  /** The value as people read it: "7 h". */
  text: string;
  label: string;
  /** Only expected. */
  later?: boolean;
}
export interface BarChartProps {
  /** What one sees in it: "Tuesday was the longest day". */
  title: string;
  bars: readonly Bar[];
  selected?: string;
  onSelect?: (id: string) => void;
}

/** A few bars, one of them chosen, and the same as a table. For more than that take a library of charts. */
export function BarChart({ title, bars, selected = bars.at(-1)?.id, onSelect }: BarChartProps) {
  const [table, setTable] = useState(false);
  const most = Math.max(1, ...bars.map(({ value }) => value ?? 0));
  return (
    <div>
      <Css />
      <p className="s-large">{title}</p>
      {table ? (
        <Table
          label={title}
          rows={bars}
          columns={[
            { id: "label", label: "" },
            { id: "text", label: "" },
          ]}
        />
      ) : (
        <div className="bars" role="group" aria-label={title}>
          {bars.map(({ id, value, text, label, later }) => (
            <button
              key={id}
              type="button"
              aria-pressed={id === selected}
              data-later={later}
              style={{ ["--part" as string]: `${((value ?? 0) / most) * 100}%` }}
              onClick={() => onSelect?.(id)}
            >
              <b>{text}</b>
              <i />
              <small>{label}</small>
            </button>
          ))}
        </div>
      )}
      <Button variant="ghost" onPress={() => setTable(!table)}>
        {table ? "Show as a chart" : "Show as a table"}
      </Button>
    </div>
  );
}

/** How a whole is shared out, as one line. */
export const Shares = ({ title, bars }: Pick<BarChartProps, "title" | "bars">) => (
  <div className="shares" role="group" aria-label={title}>
    <Css />
    {bars.map(({ id, value, text, label }) => (
      <div key={id} style={{ flexGrow: value ?? 0 }}>
        <i />
        <b>{text}</b>
        <small>{label}</small>
      </div>
    ))}
  </div>
);
