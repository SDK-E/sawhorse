import { createMachine, field, model } from "@sdk-e/sawhorse-core";
import { poolOf } from "@sdk-e/sawhorse-core/part";
import { createPeople } from "@sdk-e/sawhorse-people";
import { expect, test, vi } from "vitest";
import { startPostgres } from "./postgres.ts";

const visit = (index?: readonly (readonly any[])[]) =>
  model({
    name: "visit",
    fields: { place: field.text(), minutes: field.number() },
    ...(index && { index }),
  });

/** The new version of a program: its indexes are made while the first people sign in. */
async function program(database: string) {
  const machine = await createMachine({ database, find: () => undefined });
  const people = await createPeople({ machine, name: "Club", mail: () => {}, dev: true });
  await machine.apply([visit([["place"], ["minutes"], ["-minutes", "place"]])]);
  const headers = { cookie: "sawhorse.session_token=a" };
  const signIn = async (after: number) => {
    await new Promise((go) => setTimeout(go, after));
    return people.whoAsks(new Request("http://club.test/", { headers }));
  };
  return { machine, found: await Promise.allSettled([20, 60, 200, 500, 900].map(signIn)) };
}

test("people sign in while two programs start and make new indexes on a large table", async () => {
  const database = await startPostgres();
  const before = await createMachine({ database: database.url, find: () => undefined });
  await before.apply([visit()]);
  await before.rows(
    "set session_replication_role = replica; insert into visit (owner, place, minutes) select 'a', md5(n::text), n from generate_series(1, 150000) n; reset session_replication_role",
  );
  await before.close();
  const both = await Promise.all([program(database.url), program(database.url)]);
  for (const { found } of both)
    for (const one of found) expect(one).toMatchObject({ status: "fulfilled" });
  const made = `select indisvalid as good from pg_index where indrelid = 'visit'::regclass and indexrelid::regclass::text like '%visit by %'`;
  await vi.waitFor(
    async () =>
      expect((await poolOf(both[0].machine).query(made)).rows).toEqual(
        ["place", "minutes", "both"].map(() => ({ good: true })),
      ),
    { timeout: 20_000, interval: 300 },
  );
  for (const { machine } of both) await machine.close();
  await database.stop();
}, 90_000);
