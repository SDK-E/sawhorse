import { DatePicker, Row, type Status } from "@sdk-e/sawhorse-screens";

export interface DateRangePickerProps {
  labels: readonly [from: string, to: string];
  /** 2027-01-15, or nothing. */
  from: string;
  to: string;
  onChange: (from: string, to: string) => void;
  status?: string | Status;
}

/** From one day to another. Whoever moves the first day past the last one moves both. */
export const DateRangePicker = ({ labels, from, to, onChange, status }: DateRangePickerProps) => (
  <Row>
    <DatePicker
      label={labels[0]}
      value={from}
      onChange={(day) => onChange(day, to && to < day ? day : to)}
    />
    <DatePicker
      label={labels[1]}
      value={to}
      {...(from && { min: from })}
      onChange={(day) => onChange(from || day, day)}
      status={status}
    />
  </Row>
);
