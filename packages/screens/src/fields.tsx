import { parseDate } from "@internationalized/date";
import type { ReactNode } from "react";
import {
  Button,
  Calendar,
  CalendarCell,
  CalendarGrid,
  Checkbox as Tick,
  DateInput,
  DatePicker as Days,
  DateSegment,
  Dialog,
  Group,
  Heading,
  Input,
  Label,
  NumberField as Amount,
  Text,
  TextArea,
  TextField as Words,
} from "react-aria-components";
import { Floating } from "./overlay.tsx";
import { useTheme } from "./provider.tsx";
import { StatusText, type Status } from "./status.tsx";
import { useWriter } from "./values.ts";

export interface FieldProps {
  /** Always in sight above it. */
  label: string;
  /** What is wrong with it, in one sentence, and how to repair it. */
  error?: string | undefined;
  /** What is true of it: saved, only for some, in other words. */
  status?: string | Status | undefined;
  required?: boolean;
}

/** What the library of the fields calls these. */
export const given = ({ error, required = false }: Omit<FieldProps, "label">) => ({
  className: "s-field",
  isInvalid: Boolean(error),
  isRequired: required,
  validationBehavior: "aria" as const,
});

/** What stands under a field, read out together with it. */
export const Below = ({ error, status }: Pick<FieldProps, "error" | "status">) => (
  <Text slot="description" elementType="div">
    <StatusText status={error ? { text: error, urgent: true } : status} />
  </Text>
);

export interface TextFieldProps extends FieldProps {
  value: string;
  onChange: (value: string) => void;
  type?:
    | ("text" | "email" | "tel" | "url" | "search" | "password")
    | ("time" | "datetime-local" | "color");
  /** It grows with what is typed. */
  multiline?: boolean;
  /** Said when few letters are left. */
  maxLength?: number;
  placeholder?: string;
  autoComplete?: string;
  /** Which keys a phone shows: `numeric` for a code. */
  inputMode?: "text" | "numeric" | "decimal";
}

const NEAR_END = 0.1;

/** Words one types, in one line or many. */
export function TextField(props: TextFieldProps) {
  const { label, value, onChange, type = "text", multiline, maxLength } = props;
  const { placeholder = "", autoComplete, inputMode, error } = props;
  const { strings } = useTheme();
  const left = maxLength === undefined ? Infinity : maxLength - value.length;
  const isNear = maxLength !== undefined && left <= maxLength * NEAR_END;
  return (
    <Words
      {...given(props)}
      {...{ value, onChange, type }}
      {...(maxLength && { maxLength })}
      {...(autoComplete && { autoComplete })}
      {...(inputMode && { inputMode })}
    >
      <Label>{label}</Label>
      {multiline ? (
        <TextArea className="s-box" rows={1} placeholder={placeholder} />
      ) : (
        <Input className="s-box" placeholder={placeholder} />
      )}
      <Below error={error} status={isNear ? strings.lettersLeft(left) : props.status} />
    </Words>
  );
}

export interface NumberFieldProps extends FieldProps {
  value: number | null;
  /** Given when one leaves the field. */
  onChange: (value: number | null) => void;
  /** Money: `"EUR"`. In whole units, as `field.money` has it: 12.5. */
  currency?: string | undefined;
  /** After the number: km, days. */
  unit?: string;
  min?: number;
  max?: number;
  step?: number;
}

const placesOf = (currency: string): number =>
  new Intl.NumberFormat("en", { style: "currency", currency }).resolvedOptions()
    .maximumFractionDigits!;

/** A number, or money with `currency`. */
export function NumberField(props: NumberFieldProps) {
  const { label, value, onChange, currency, unit = currency, min, max, step } = props;
  const places = currency ? placesOf(currency) : undefined;
  return (
    <Amount
      {...given(props)}
      value={value ?? Number.NaN}
      onChange={(typed) => onChange(Number.isNaN(typed) ? null : typed)}
      formatOptions={{ minimumFractionDigits: places ?? 0, maximumFractionDigits: places ?? 6 }}
      {...(min !== undefined && { minValue: min })}
      {...(max !== undefined && { maxValue: max })}
      {...(step !== undefined && { step })}
    >
      <Label>{label}</Label>
      <Group className="s-box">
        <Input />
        {unit && <small>{unit}</small>}
      </Group>
      <Below {...props} />
    </Amount>
  );
}

export interface DatePickerProps extends FieldProps {
  /** 2027-01-15, or nothing. */
  value: string;
  onChange: (value: string) => void;
  min?: string;
  max?: string;
}

/** A day, typed or picked. */
export function DatePicker(props: DatePickerProps) {
  const { label, value, onChange, min, max, error } = props;
  const write = useWriter();
  return (
    <Days
      {...given(props)}
      value={value ? parseDate(value) : null}
      onChange={(day) => onChange(day?.toString() ?? "")}
      {...(min && { minValue: parseDate(min) })}
      {...(max && { maxValue: parseDate(max) })}
    >
      <Label>{label}</Label>
      <Group className="s-box">
        <DateInput>{(segment) => <DateSegment segment={segment} />}</DateInput>
        <Button className="s-arrow">⌄</Button>
      </Group>
      <Below error={error} status={props.status ?? write(value)} />
      <Floating>
        <Dialog className="s-calendar">
          <Calendar>
            <header className="s-between">
              <Button slot="previous" className="s-arrow">
                ‹
              </Button>
              <Heading />
              <Button slot="next" className="s-arrow">
                ›
              </Button>
            </header>
            <CalendarGrid weekdayStyle="narrow">
              {(day) => <CalendarCell date={day} />}
            </CalendarGrid>
          </Calendar>
        </Dialog>
      </Floating>
    </Days>
  );
}

export interface CheckboxProps extends Omit<FieldProps, "error"> {
  description?: string;
  value: boolean;
  onChange: (value: boolean) => void;
}

/** One thing to agree to. */
export function Checkbox({ value, onChange, ...words }: CheckboxProps) {
  return (
    <Tick className="s-option" isSelected={value} onChange={onChange}>
      <Said {...words} />
    </Tick>
  );
}

type SaidProps = Pick<CheckboxProps, "label" | "description" | "status">;
/** The tick of a choice, its name and what is said about it. */
export const Said = ({ label, description, status }: SaidProps): ReactNode => (
  <>
    <i className="s-tick" aria-hidden />
    <span>
      <b>{label}</b>
      {description && <small>{description}</small>}
      {status && <StatusText status={status} />}
    </span>
  </>
);
