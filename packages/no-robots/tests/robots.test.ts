import { createMachine } from "@sdk-e/sawhorse-core";
import { solveChallenge, type Challenge } from "altcha-lib";
import { deriveKey } from "altcha-lib/algorithms/web/pbkdf2";
import { SawhorseError, type AddOn } from "sawhorse";
import { beforeAll, expect, test } from "vitest";
import { noRobots } from "../src/index.ts";

type Here = Parameters<AddOn["begin"]>[0];
interface Asking {
  who?: string;
  proof?: string;
  method?: string;
}
type Refusal = { error: { code: string; details: Challenge } };
let answer: (path: string, asking?: Asking) => Promise<Response | undefined>;

beforeAll(async () => {
  const machine = await createMachine({ database: "memory:", find: () => undefined });
  const added = await noRobots({
    forms: [{ name: "contact-us" }, { name: "help" }],
    usual: 4,
  }).begin({
    machine,
  } as unknown as Here);
  answer = async (path, { who = "guest:1", proof, method = "POST" } = {}) => {
    const headers = proof ? { "no-robots": proof } : {};
    const request = new Request(`https://club.example/api/${path}`, { method, headers });
    try {
      return (
        (await added.answer!(request, async () => ({ who, cookies: [] }) as never)) ?? undefined
      );
    } catch (error) {
      if (!SawhorseError.is(error)) throw error;
      return error.toResponse();
    }
  };
}, 30_000);

const taskOf = async (path: string): Promise<Challenge> => {
  const refused = await answer(path);
  expect(refused?.status).toBe(428);
  const { error } = (await refused!.json()) as Refusal;
  expect(error.code).toBe("no_robots.work");
  return error.details;
};
const packed = (all: object) => Buffer.from(JSON.stringify(all)).toString("base64");
const done = async (challenge: Challenge) => ({
  challenge,
  solution: await solveChallenge({ challenge, deriveKey }),
});

test("a guest's form goes through once its browser has worked, and only once", async () => {
  const proof = packed(await done(await taskOf("actions/contact-us")));
  expect(await answer("actions/contact-us", { proof })).toBeUndefined();
  expect((await answer("actions/contact-us", { proof }))?.status).toBe(428);
});

test("what was done for one form opens no other, and nothing made up does", async () => {
  const all = await done(await taskOf("agents/help"));
  expect((await answer("actions/contact-us", { proof: packed(all) }))?.status).toBe(428);
  const { challenge, solution } = all;
  const easy = { ...challenge, parameters: { ...challenge.parameters, cost: 1, keyPrefix: "0" } };
  const lasting = { ...challenge, parameters: { ...challenge.parameters, expiresAt: 9e9 } };
  for (const made of [
    { challenge: easy, solution: await solveChallenge({ challenge: easy, deriveKey }) },
    { challenge: lasting, solution },
    { challenge, solution: { ...solution, derivedKey: "00" } },
    { challenge },
    [],
  ])
    expect((await answer("agents/help", { proof: packed(made) }))?.status).toBe(428);
  expect((await answer("agents/help", { proof: "no JSON" }))?.status).toBe(428);
  expect(await answer("agents/help", { proof: packed(all) })).toBeUndefined();
});

test("a name written in another way is still that form", async () => {
  expect((await answer("actions/contact%2Dus"))?.status).toBe(428);
  expect(await answer("actions/%E0%A4%A")).toBeUndefined();
});

test("whoever signed in isn't asked, and neither is anything else of the project", async () => {
  expect(await answer("actions/contact-us", { who: "ana" })).toBeUndefined();
  expect(await answer("actions/order")).toBeUndefined();
  expect(await answer("actions/contact-us", { method: "GET" })).toBeUndefined();
});

const triesOf = async (): Promise<number> => {
  const challenge = await taskOf("actions/contact-us");
  return (await solveChallenge({ challenge, deriveKey }))!.counter;
};
test("a flood makes the work longer, up to sixteen times", async () => {
  expect(await triesOf()).toBeLessThanOrEqual(1200);
  for (let time = 0; time < 80; time++) await answer("actions/contact-us");
  expect(await triesOf()).toBeGreaterThanOrEqual(1600);
}, 30_000);
