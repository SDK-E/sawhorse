import { action, createMachine, sql, type Machine } from "@sdk-e/sawhorse-core";
import { afterAll, beforeAll, expect, test } from "vitest";
import type { AuthConfig, Mail } from "../src/config.ts";
import { createPeople, type People } from "../src/index.ts";
import { Browser } from "./browser.ts";

const sent: Mail[] = [];
const members = action({ name: "members", execute: () => sql("select email from members") });
let machine: Machine;
beforeAll(async () => {
  machine = await createMachine({ database: "memory:", find: () => members });
  await machine.rows("create table members (email text)");
  await machine.rows("select sawhorse.let('select on members')");
  await machine.rows("insert into members values ('ana@school.example')");
});
afterAll(() => machine.close());

const open = (auth: AuthConfig): Promise<People> =>
  createPeople({ machine, name: "School", mail: (one) => sent.push(one), dev: true, auth });
/** Asks for a code, and types the one in the last mail. */
async function comesIn(browser: Browser, email: string) {
  const asked = await browser.post("email-otp/send-verification-otp", { email, type: "sign-in" });
  const otp = /\d{6}/.exec(sent.at(-1)!.text)?.[0];
  return { asked, otp, said: await browser.post("sign-in/email-otp", { email, otp: otp ?? "1" }) };
}
const nameOf = async (browser: Browser) => (await (await browser.get("ways")).json()).user?.email;

test("only these addresses come in, and a stranger learns nothing on the page", async () => {
  const people = await open({ only: ["bo@home.example", "@School.example"], guests: false });
  const [ana, bo, eve] = [1, 2, 3].map(() => new Browser(people)) as [Browser, Browser, Browser];
  const first = await comesIn(ana, "Ana@school.example");
  expect([first.asked.status, await nameOf(ana)]).toEqual([200, "ana@school.example"]);
  await comesIn(bo, "bo@home.example");
  expect(await nameOf(bo)).toBe("bo@home.example");
  for (const email of ["eve@home.example", "eve@notschool.example", "ana@school.example.evil"]) {
    const { asked, otp, said } = await comesIn(eve, email);
    expect([asked, otp, said.status >= 400]).toEqual([first.asked, undefined, true]);
    expect(sent.at(-1)).toMatchObject({ to: email, text: expect.stringContaining("may not come") });
    expect(await nameOf(eve)).toBeUndefined();
  }
});

test("the project's own data may say who, and whoever is taken off is out at once, also with a key", async () => {
  const people = await open({
    apiKeys: true,
    only: async (email) =>
      (await sql("select 1 from members where email = $1", [email])).length === 1,
  });
  const ana = new Browser(people);
  await comesIn(ana, "ana@school.example");
  const { key } = await ana.post("api-key/create", { name: "My phone", metadata: {} });
  const byKey = () =>
    people.whoAsks(new Request(ana.url, { headers: { authorization: `Bearer ${key}` } }));
  expect((await byKey()).who).toBe((await ana.asks()).who);
  await machine.rows("delete from members");
  expect(await ana.post("update-user", { name: "Ana" })).toMatchObject({ status: 401 });
  expect(await nameOf(ana)).toBeUndefined();
  expect((await ana.asks()).who).toMatch(/^guest:/);
  await expect(byKey()).rejects.toThrow("may not come in here");
});

test("a code that was sent before doesn't help whoever is taken off in between", async () => {
  const may = new Set(["cleo@school.example"]);
  const people = await open({ only: (email) => may.has(email) });
  const cleo = new Browser(people);
  const email = "cleo@school.example";
  await cleo.post("email-otp/send-verification-otp", { email, type: "sign-in" });
  const otp = /\d{6}/.exec(sent.at(-1)!.text)![0];
  may.clear();
  expect(await cleo.post("sign-in/email-otp", { email, otp })).toMatchObject({
    status: 403,
    error: { message: "This address may not come in here. Ask whoever runs it." },
  });
});
