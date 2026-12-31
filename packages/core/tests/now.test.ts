import { afterAll, expect, test, vi } from "vitest";
import { action, createMachine, job, type Machine } from "../src/index.ts";

/** What somebody may change while the project runs. */
const now = { roles: ["user"], limit: "2 per hour" as const, schedule: "every hour" };
let ran = 0;
const water = action({
  name: "water",
  roles: () => now.roles,
  limit: () => (now.limit ? now.limit : undefined),
  execute: () => "wet",
});
const report = job({
  name: "report",
  schedule: () => now.schedule,
  execute: () => void (ran += 1),
});
const all = [water, report];
let machine: Machine;
afterAll(() => machine.close());

const due = async () => {
  const text = "select due from sawhorse.call where name = 'report' and status = 'queued'";
  return (await machine.rows<{ due: Date }>(text)).map(({ due: at }) =>
    at.toISOString().slice(11, 16),
  );
};

test("roles, a limit and a schedule may be a function, and count as they are now", async () => {
  machine = await createMachine({
    database: "memory:",
    find: (name) => all.find((one) => one.name === name),
  });
  await machine.apply(all);
  machine.work();
  const press = (who: string) =>
    machine.start(water, {}, { who }).then(({ id }) => machine.settled(id));
  await expect(press("guest:1")).rejects.toThrow("Sign in first.");
  now.roles = ["guest", "user"];
  expect((await press("guest:1")).output).toBe("wet");
  expect((await press("guest:1")).output).toBe("wet");
  await expect(press("guest:1")).rejects.toThrow("No more than 2 per hour.");

  expect(await due()).toEqual([expect.stringMatching(/:00$/)]);
  now.schedule = "17 4 * * *";
  await expect.poll(due, { timeout: 5000 }).toEqual(["04:17"]);
  now.schedule = "whenever";
  await new Promise((go) => setTimeout(go, 1500));
  expect(await due()).toEqual(["04:17"]);
  now.schedule = "17 5 * * *";
  await expect.poll(due, { timeout: 5000 }).toEqual(["05:17"]);
  expect(ran).toBe(0);
}, 20_000);

test("a schedule that is asked for each time is not asked while the job is written", () => {
  const schedule = vi.fn(() => "every hour");
  job({ name: "later", schedule, execute: () => null });
  expect(schedule).not.toHaveBeenCalled();
});
