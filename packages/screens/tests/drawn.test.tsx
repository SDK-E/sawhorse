import { ThemeProvider } from "@sdk-e/sawhorse-screens";
import type { ReactNode } from "react";
import { renderToString } from "react-dom/server";
import { expect, test } from "vitest";
import { samples } from "../trials/shelf/samples.tsx";
import { screens } from "../trials/shelf/screens.tsx";
import { theme } from "../trials/shelf/theme/theme.ts";

const same = (words: string): string => words;
const draw = (part: ReactNode, look = {}): string =>
  renderToString(<ThemeProvider {...look}>{part}</ThemeProvider>);

test.each(Object.keys(samples))("%s is drawn on a server", (name) => {
  expect(draw(samples[name]?.(same)).replace(/<style.*?<\/style>/gs, "")).toMatch(/\w+[.?]?<\//);
});

test.each(Object.keys(screens))("the screen %s is drawn on a server, in any look", (name) => {
  const Screen = screens[name] as (props: { t: typeof same }) => ReactNode;
  for (const look of [{}, { theme, dark: true, locale: "ar" }])
    expect(draw(<Screen t={same} />, look)).toMatch(/Orders/);
});
