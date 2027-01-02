import { ThemeProvider, useRegion } from "@sdk-e/sawhorse-screens";
import { useWriter, VisitContext } from "@sdk-e/sawhorse-screens/live";
import { useContext } from "react";
import { renderToString } from "react-dom/server";
import { expect, test } from "vitest";

const When = () => <p>{useWriter()("2026-12-03")}</p>;
const Words = () => <>{`${useContext(VisitContext).language} ${useRegion()}`}</>;
const drawn = (region?: string, locale?: string): string => {
  const Visitor = () => (
    <VisitContext value={{ ...useContext(VisitContext), language: "en", region }}>
      <ThemeProvider {...(locale && { locale })}>
        <When />
        <Words />
      </ThemeProvider>
    </VisitContext>
  );
  return renderToString(<Visitor />);
};

test("dates are written as where the reader lives, and the words stay those of the page", () => {
  expect(drawn()).toContain("<p>December 3, 2026</p>en en");
  expect(drawn("en-GB")).toContain("<p>3 December 2026</p>en en-GB");
  expect(drawn("en-GB", "de")).toContain("<p>3. Dezember 2026</p>en de");
});
