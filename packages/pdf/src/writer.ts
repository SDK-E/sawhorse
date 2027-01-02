/** Writes numbers and days as the reader's language does. What is empty gives an empty text. */
export interface Writer {
  /** `money(1234.5, "EUR")`: 1.234,50 € in German. */
  money: (amount: number | null | undefined, currency: string) => string;
  number: (value: number | null | undefined, how?: Intl.NumberFormatOptions) => string;
  /** 3 May 2027. */
  day: (value: string | Date | null | undefined) => string;
  /** 3 May 2027, 14:30. */
  time: (value: string | Date | null | undefined) => string;
}

/** A paper has one language and one place, whoever opens it. `zone` is where its clock stands: `"Europe/Paris"`. */
export function writerFor(language = "en", zone = "UTC"): Writer {
  const dated = (how: Intl.DateTimeFormatOptions) => {
    const format = new Intl.DateTimeFormat(language, how);
    return (value: string | Date | null | undefined) =>
      value ? format.format(new Date(value)) : "";
  };
  const number: Writer["number"] = (value, how) => value?.toLocaleString(language, how) ?? "";
  return {
    number,
    money: (amount, currency) => number(amount, { style: "currency", currency }),
    day: dated({ dateStyle: "long", timeZone: "UTC" }),
    time: dated({ dateStyle: "long", timeStyle: "short", timeZone: zone }),
  };
}
