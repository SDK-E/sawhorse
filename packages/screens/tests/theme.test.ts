import { expect, test } from "vitest";
import { styles } from "../src/styles.ts";
import { cssOf, defaultTheme } from "../src/theme.ts";

test("a theme says only what is different, by day and by night", () => {
  const css = cssOf({ light: { accent: "#0a7d4f" }, radius: { button: 99 } }, ".x", undefined);
  const [day = "", night = ""] = css.split("@media(prefers-color-scheme:dark)");
  expect(day).toContain("--s-accent:#0a7d4f;");
  expect(day).toContain("--s-button-radius:99px;");
  expect(day).toContain(`--s-field-radius:${defaultTheme.radius.field}px;`);
  expect(night).toContain(`--s-accent:${defaultTheme.dark.accent};`);
});

test("the parts only name values that the theme gives", () => {
  const given = cssOf({}, ".x", false);
  const named = new Set(styles.match(/--s-[a-z-]+/g));
  expect([...named].filter((name) => !given.includes(`${name}:`))).toEqual([]);
});

/** How much light a color gives back, as WCAG counts it. */
const light = (color: string): number => {
  const parts = [1, 3, 5].map((at) => Number.parseInt(color.slice(at, at + 2), 16) / 255);
  const [r, g, b] = parts.map((part) =>
    part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4,
  );
  return 0.2126 * (r ?? 0) + 0.7152 * (g ?? 0) + 0.0722 * (b ?? 0);
};
const contrast = (one: string, other: string): number => {
  const [low = 0, high = 0] = [light(one), light(other)].toSorted((a, b) => a - b);
  return (high + 0.05) / (low + 0.05);
};

test.each(["light", "dark"] as const)("words can be read in the plain look, %s", (mode) => {
  const { background, subtle, text, muted, outline, link, ...more } = defaultTheme[mode];
  for (const [one, other] of [
    [text, background],
    [muted, background],
    [muted, subtle],
    [link, background],
    [more.onAccent, more.accent],
    [more.danger, background],
    [more.onAi, more.ai],
  ] as const)
    expect(contrast(one, other)).toBeGreaterThanOrEqual(4.5);
  expect(contrast(outline, background)).toBeGreaterThanOrEqual(3);
});

test("light-dark() of a project finds which of both it is, also where a build wrote it in another way", () => {
  expect(cssOf({}, ".x", false)).toContain("--lightningcss-light:initial;--lightningcss-dark: ;");
  expect(cssOf({}, ".x", true)).toContain("--lightningcss-dark:initial;--lightningcss-light: ;");
});
