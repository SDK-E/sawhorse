import { usePath, useSearchParams, VisitContext } from "@sdk-e/sawhorse-screens/live";
import { renderToString } from "react-dom/server";
import { expect, test } from "vitest";

const Here = () => `${usePath()} in ${useSearchParams().get("town")}`;

test("a page knows its address, and what stands after the question mark, while the server draws it", () => {
  const visit = {
    path: "/orders/7",
    search: "?town=Le%20Mans",
    language: "en",
    known: () => undefined,
    leads: (href: string) => href,
    say: (text: string) => text,
  };
  expect(
    renderToString(
      <VisitContext value={visit}>
        <Here />
      </VisitContext>,
    ),
  ).toBe("/orders/7 in Le Mans");
});
