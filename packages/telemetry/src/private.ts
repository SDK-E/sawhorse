import type { Event } from "@sentry/core";

/** What may say who it was, and what stands there instead. Whole addresses first, because the others stand in them too. */
const HIDDEN: readonly (readonly [RegExp, string])[] = [
  [/\b[a-z][a-z\d+.-]*:\/\/[^\s"'`<>)]+/gi, "(address)"],
  [/(?<![\w.])\/[\w-]+\/[\w/-]+(?![\w./-])/g, "(address)"],
  [/\?[\w.%-]+=[^\s"'`<>)]*/g, "?(left out)"],
  [/[^\s"'`<>(),;:]+@[^\s"'`<>(),;:]+/g, "(mail address)"],
  [/\+?(?:\d[ .()/-]?){5,}\d/g, "(number)"],
  [/\b(?=[\w-]*\d)[\w-]{12,}/g, "(code)"],
];
const hidden = (words: string): string =>
  HIDDEN.reduce((said, [what, instead]) => said.replace(what, instead), words.slice(0, 2000));

/** The maker of a model may repeat in its error what was asked. Agents mark it, and only what kind it was is sent. */
export const isOfMaker = (error: unknown): boolean =>
  Boolean((error as Record<symbol, unknown> | undefined)?.[Symbol.for("sawhorse.private")]);

/** An error whose words don't say who it was. What somebody typed may still stand in them: nobody can tell that from the rest. */
export const withoutWho = ({ exception, ...event }: Event, ofMaker = false): Event => ({
  ...event,
  exception: {
    values: (exception?.values ?? []).map((one) => ({
      ...one,
      value: ofMaker ? "(what the maker of the model said)" : hidden(one.value ?? ""),
    })),
  },
});
