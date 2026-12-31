import { parseTime } from "@internationalized/date";
import { DateInput, DateSegment, Label, TimeField as Time } from "react-aria-components";

export interface TimeFieldProps {
  label: string;
  /** 09:30, or nothing. */
  value: string;
  onChange: (value: string) => void;
}

/** An hour of the day. */
export const TimeField = ({ label, value, onChange }: TimeFieldProps) => (
  <Time
    className="s-field"
    value={value ? parseTime(value) : null}
    onChange={(time) => onChange(time?.toString().slice(0, 5) ?? "")}
  >
    <Label>{label}</Label>
    <DateInput className="s-box">{(segment) => <DateSegment segment={segment} />}</DateInput>
  </Time>
);
