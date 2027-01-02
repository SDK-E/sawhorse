// A person makes a key for a program that may do one thing. It must never be good for another one, wherever it is shown.
import { expect, test } from "vitest";
import { createMachine } from "@sdk-e/sawhorse-core";
import { withAddOns, type AddOn, type Addition } from "../src/add-ons.ts";
import { peopleOf } from "../src/people.ts";

/** An add-on whose address names this, asked with a key that may do `actions`, or by the person. */
async function asked(may: string[], actions?: string[]) {
  const answer: Addition["answer"] = async (_, whoAsks) => Response.json(await whoAsks(...may));
  const addOns = [{ name: "readings", begin: () => ({ answer }) }];
  const config = { name: "Garden", port: 3000, languages: ["en"], addOns };
  const people = { whoAsks: async () => ({ who: "ana", cookies: [], actions }) };
  const whole = await withAddOns({} as never, config as never, [], people as never);
  const said = await whole.before.request("/api/readings/csv");
  return { status: said.status, ...((await said.json()) as object) };
}

test("the key of a program is refused where nothing is said about keys", async () => {
  expect(await asked([], ["newest-values"])).toMatchObject({
    status: 403,
    error: { code: "forbidden", message: expect.stringContaining("No key of a program") },
  });
  expect(await asked([])).toMatchObject({ status: 200, who: "ana" });
});

test("where a name is said, only a key for that gets in, and it is told of nothing else it may", async () => {
  expect(await asked(["list-reading"], ["newest-values"])).toMatchObject({
    status: 403,
    error: { message: "This key is not for list-reading." },
  });
  const both = await asked(["list-reading", "list-house"], ["newest-values", "list-house"]);
  expect(both).toMatchObject({ status: 200, actions: ["list-house"] });
  expect(await asked(["list-reading"])).toMatchObject({ status: 200, who: "ana" });
});

test("a key for nothing opens nothing", async () => {
  expect((await asked(["list-reading"], [])).status).toBe(403);
});

test("an add-on says who asks with a key of its own, and signing in says all the others", async () => {
  const machine = await createMachine({ database: "memory:", find: () => undefined });
  const from: (string | undefined)[] = [];
  const asks: AddOn["asks"] = async ({ headers }, { address }) => {
    from.push(address);
    return headers.has("authorization") ? { who: "record:sensor:a", actions: [] } : undefined;
  };
  const addOns = [{ name: "devices", begin: () => ({}), asks }];
  const config = { name: "Garden", port: 3000, languages: ["en"], addOns, auth: { guests: false } };
  const { whoAsks } = await peopleOf(machine, config as never);
  const ask = (headers: Record<string, string>) =>
    whoAsks(new Request("http://localhost/api/calls", { headers }));
  const device = { authorization: "Bearer a", "x-forwarded-for": "203.0.113.7, 10.0.0.1" };
  expect(await ask(device)).toEqual({ who: "record:sensor:a", actions: [], cookies: [] });
  await expect(ask({})).rejects.toThrow("Sign in first");
  expect(from).toEqual(["203.0.113.7", undefined]);
  await machine.close();
});
