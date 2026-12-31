import { Label, Slider, SliderOutput, SliderThumb, SliderTrack } from "react-aria-components";

const css = `
.timeline>:last-child{height:44px;margin:0 14px;background:linear-gradient(var(--s-border),var(--s-border)) center/100% 2px no-repeat}
.timeline .thumb{top:50%;width:28px;height:28px;border-radius:50%;background:var(--s-accent)}`;

export interface TimelineSliderProps {
  label: string;
  /** The oldest first. */
  marks: readonly { id: string; label: string }[];
  value: string;
  onChange: (id: string) => void;
}

/** Goes back and forth between versions. */
export const TimelineSlider = ({ label, marks, value, onChange }: TimelineSliderProps) => (
  <Slider
    className="timeline"
    maxValue={Math.max(1, marks.length - 1)}
    value={marks.findIndex(({ id }) => id === value)}
    onChange={(at) => onChange(marks[Number(at)]?.id ?? value)}
  >
    <style href="timeline" precedence="default">
      {css}
    </style>
    <Label className="s-small s-muted">{label}</Label>
    <SliderOutput>{({ state }) => <p>{marks[state.values[0] ?? 0]?.label}</p>}</SliderOutput>
    <SliderTrack>
      <SliderThumb className="thumb" />
    </SliderTrack>
  </Slider>
);
