import { expect, test, vi } from "vitest";
import { act } from "../src/sheets.tsx";

test("the page gets what an action gave, not the call around it", async () => {
  const call = { id: "1", status: "done", output: { secret: "whsec_abc" }, trouble: null };
  vi.stubGlobal("document", { documentElement: { lang: "en" } });
  vi.stubGlobal("fetch", async () => Response.json(call));
  expect(await act("webhook-secret", { id: "a" })).toEqual({ secret: "whsec_abc" });
});
