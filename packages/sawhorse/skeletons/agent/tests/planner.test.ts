import { expect, test } from "vitest";
import { fake, person } from "sawhorse/test";
import { planner } from "../src/agents/planner.ts";
import { task } from "../src/models/task.ts";

test("the planner puts a task on the list, for this person alone", async () => {
  const ana = await person();
  const bo = await person();
  // What the model says, one after the other. The tools are the real ones.
  fake(planner, [{ tool: "addTask", input: { title: "Buy stamps" } }, "It is on your list."]);

  const { text } = await ana.run(planner, { message: "Remind me of stamps" });
  expect(text).toBe("It is on your list.");
  expect(await ana.run(() => task.list())).toMatchObject([{ title: "Buy stamps", done: false }]);
  expect(await bo.run(() => task.count())).toBe(0);
});
