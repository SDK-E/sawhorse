import { expect, test } from "vitest";
import { brokenIn } from "../src/try/visitor.ts";

test("what breaks with nobody looking is a fault, and a model without a key is none", () => {
  const said = [
    "  tell-buyers, call 12: Error: no such order",
    "  tell-buyers, call 13: Error: no such order",
    "  planner, call 14: APICallError [AI_APICallError]: invalid x-api-key",
    "  page    http://localhost:3000",
  ].join("\n");
  expect(brokenIn(said)).toEqual(["tell-buyers broke: Error: no such order"]);
});
