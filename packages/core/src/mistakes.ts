import { z } from "zod";

type Mistake = Parameters<z.core.$ZodErrorMap>[0];
type Of<Code> = Extract<Mistake, { code: Code }>;

const KINDS: Readonly<Record<string, string>> = {
  string: "Write a text.",
  number: "Write a number.",
  int: "Write a whole number.",
  boolean: "Say yes or no.",
  date: "Give a date.",
  array: "Give a list.",
};
const FORMS: Readonly<Record<string, string>> = {
  email: "Write a mail address, like ana@example.com.",
  url: "Write a web address, like https://example.com.",
  date: "Write a date, like 2027-01-31.",
  datetime: "Write a date and a time, like 2027-01-31T09:00:00Z.",
  time: "Write a time, like 09:30.",
};
const day = (value: unknown): string => new Date(Number(value)).toISOString().slice(0, 10);

const tooSmall = ({ origin, minimum, inclusive }: Of<"too_small">): string => {
  if (origin === "string" && minimum === 1) return "This is needed.";
  if (origin === "string") return `Write at least ${minimum} characters.`;
  if (origin === "date") return `Choose ${day(minimum)} or later.`;
  if (origin === "array" || origin === "set") return `Give at least ${minimum}.`;
  return inclusive ? `Write ${minimum} or more.` : `Write more than ${minimum}.`;
};
const tooBig = ({ origin, maximum, inclusive }: Of<"too_big">): string => {
  if (origin === "string") return `Write no more than ${maximum} characters.`;
  if (origin === "date") return `Choose ${day(maximum)} or earlier.`;
  if (origin === "array" || origin === "set") return `Give no more than ${maximum}.`;
  return inclusive ? `Write ${maximum} or less.` : `Write less than ${maximum}.`;
};

const SAYS: { [Code in Mistake["code"]]?: (mistake: Of<Code>) => string } = {
  too_small: tooSmall,
  too_big: tooBig,
  invalid_type: ({ input, expected }) =>
    (input ?? undefined) === undefined
      ? "This is needed."
      : (KINDS[expected] ?? `This has to be of the kind ${expected}.`),
  invalid_value: ({ values }) =>
    values.length === 1
      ? `This has to be ${String(values[0])}.`
      : `Choose one of: ${values.join(", ")}.`,
  invalid_format: ({ format }) => FORMS[format] ?? "This isn't written as it has to be.",
  not_multiple_of: ({ divisor }) => `Write a multiple of ${divisor}.`,
  unrecognized_keys: ({ keys }) =>
    `Leave this out, nothing here has that name: ${keys.join(", ")}.`,
};

// What somebody has to do, in the words of a person. A message of your own in a schema wins.
z.config({
  localeError: (mistake) =>
    (SAYS[mistake.code] as ((of: Mistake) => string) | undefined)?.(mistake) ??
    "This doesn't fit here.",
});
