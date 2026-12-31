import { expect, test } from "vitest";
import { z } from "zod";
import { action, checked } from "../src/action.ts";
import { meant } from "../src/nearest.ts";

const said = async (schema: z.ZodType, input: unknown): Promise<string> => {
  const made = action({ name: "add", inputSchema: z.object({ it: schema }), execute: () => null });
  return checked(made, { it: input }).then(
    () => "fits",
    (error: Error) => error.message.replace("add: it: ", ""),
  );
};

test("what doesn't fit is said in the words of a person", async () => {
  expect(await said(z.string(), undefined)).toBe("This is needed.");
  expect(await said(z.string().min(1), "")).toBe("This is needed.");
  expect(await said(z.string().min(3), "ab")).toBe("Write at least 3 characters.");
  expect(await said(z.string().max(3), "abcd")).toBe("Write no more than 3 characters.");
  expect(await said(z.number(), "two")).toBe("Write a number.");
  expect(await said(z.int(), 1.5)).toBe("Write a whole number.");
  expect(await said(z.int().min(1).max(5), 9)).toBe("Write 5 or less.");
  expect(await said(z.number().positive(), 0)).toBe("Write more than 0.");
  expect(await said(z.array(z.string()).max(2), ["a", "b", "c"])).toBe("Give no more than 2.");
  expect(await said(z.enum(["open", "planned"]), "x")).toBe("Choose one of: open, planned.");
  expect(await said(z.email(), "ana")).toBe("Write a mail address, like ana@example.com.");
  expect(await said(z.iso.date(), "1.2.")).toBe("Write a date, like 2027-01-31.");
  expect(await said(z.date().min(new Date("2027-01-31")), new Date(0))).toBe(
    "Choose 2027-01-31 or later.",
  );
  expect(await said(z.string().min(3, "Say a bit more"), "a")).toBe("Say a bit more.");
});

test("a name that is nearly right is recognised", () => {
  const names = ["list", "docs", "add-task", "finish-task"];
  expect(meant("lst", names)).toBe(" Do you mean list?");
  expect(meant("add-tsk", names)).toBe(" Do you mean add-task?");
  expect(meant("finish", names)).toBe(" Do you mean finish-task?");
  expect(meant("banana", names)).toBe("");
});
