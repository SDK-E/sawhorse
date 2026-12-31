import { useList } from "@sdk-e/sawhorse-screens/live";
import { model, field } from "@sdk-e/sawhorse-core";
import { createElement } from "react";
import { expect, it } from "vitest";
import { createDraw } from "../src/draw.tsx";

const [first, second] = ["first", "second"].map((name) =>
  model({ name, fields: { title: field.text() } }),
);
/** Knows about the second list only once the first one is there. */
function Page() {
  useList(first!);
  useList(second!);
  return createElement("p", null, "drawn");
}

it("asks at once for the lists a visitor's page asked for before, never somebody else's", async () => {
  const draw = createDraw({
    pages: [{ path: "/", load: async () => ({ default: Page }) }],
    frames: {},
    kinds: {},
    languages: ["en"],
    words: [],
  });
  let [open, most] = [0, 0];
  const ask = async () => {
    most = Math.max(most, ++open);
    await new Promise((done) => setTimeout(done, 5));
    open--;
    return { rows: [], next: null };
  };
  const visit = (who = "ann") => draw(new URL("http://here/"), "en", ask, who);
  const before = await visit();
  expect([most, Object.keys(before!.known).length]).toEqual([1, 2]);
  await visit("ben");
  expect(most).toBe(1);
  expect(await visit()).toEqual(before);
  expect(most).toBe(2);
});
