import { ThemeProvider } from "@sdk-e/sawhorse-screens";
import { DarkModePicker, VisitContext } from "@sdk-e/sawhorse-screens/live";
import { useContext } from "react";
import { renderToString } from "react-dom/server";
import { expect, test } from "vitest";

/** As a server draws it for whoever chose `shade`. */
function drawn(shade?: string, look = {}): string {
  const Visitor = () => (
    <VisitContext value={{ ...useContext(VisitContext), shade }}>
      <ThemeProvider {...look}>
        <DarkModePicker />
      </ThemeProvider>
    </VisitContext>
  );
  return renderToString(<Visitor />);
}
const AS_DEVICE = "prefers-color-scheme:dark";

test("who chose nothing gets both looks, and the device decides", () => {
  const page = drawn();
  expect(page).toContain(AS_DEVICE);
  expect(page).toContain("{color-scheme:light dark}");
  expect(page).toMatch(/As the device.*Light.*Dark/s);
});

test.each([
  ["dark", "light"],
  ["light", "dark"],
])("who chose %s gets it from the first line on, whatever the device says", (shade, other) => {
  const page = drawn(shade);
  expect(page).toContain(`{color-scheme:${shade}}`);
  expect(page).not.toContain(`color-scheme:${other}`);
  expect(page).not.toContain(AS_DEVICE);
});

test("a page that is always dark stays so", () => {
  expect(drawn("light", { dark: true })).toContain("{color-scheme:dark}");
});
