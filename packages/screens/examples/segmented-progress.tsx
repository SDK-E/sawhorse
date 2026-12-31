import { Label, Meter } from "react-aria-components";

const css = `
.segments{display:flex;gap:3px;height:12px;margin-top:10px}
.segments i{flex:1;background:color-mix(in srgb,var(--s-text-color) 15%,var(--s-background))}
.segments [data-on]{background:var(--s-accent)}`;

/** So many of so many, as blocks one can count. More than 24 are drawn as tenths. */
export function SegmentedProgress(props: { label: string; value: number; total: number }) {
  const { label, value, total } = props;
  const all = total > 24 ? 10 : total;
  return (
    <Meter value={value} maxValue={total}>
      <style href="segments" precedence="default">
        {css}
      </style>
      <Label data-strong="true">{label}</Label>
      <span className="segments">
        {Array.from({ length: all }, (_, at) => (
          <i key={at} data-on={at < Math.round((value / total) * all) || undefined} />
        ))}
      </span>
    </Meter>
  );
}
