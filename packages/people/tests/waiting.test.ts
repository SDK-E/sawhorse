import { createMachine } from "@sdk-e/sawhorse-core";
import { poolOf } from "@sdk-e/sawhorse-core/part";
import { expect, test, vi } from "vitest";
import { createPeople } from "../src/index.ts";
import { startPostgres } from "./postgres.ts";

test("whoever signs in while another program sets sign-in up doesn't wait inside the database", async () => {
  const database = await startPostgres();
  const machine = await createMachine({ database: database.url, find: () => undefined });
  const people = await createPeople({ machine, name: "Club", mail: () => {}, dev: true });
  const other = await poolOf(machine).connect();
  await other.query("select pg_advisory_lock(7295)");
  const headers = { cookie: "sawhorse.session_token=a" };
  const asked = people.whoAsks(new Request("http://club.test/", { headers }));
  const asking =
    "select 1 from pg_stat_activity where query like '%advisory_lock(7295)%' and pid not in ($1, pg_backend_pid())";
  const pid = (other as unknown as { processID: number }).processID;
  await vi.waitFor(async () => expect((await other.query(asking, [pid])).rows).not.toEqual([]), {
    timeout: 10_000,
  });
  // An index that is made beside the work waits for whoever waits there, and then neither goes on.
  const waits = "select 1 from pg_locks where locktype = 'advisory' and not granted";
  for (let look = 0; look < 10; look++) expect((await other.query(waits)).rows).toEqual([]);
  await other.query("select pg_advisory_unlock(7295)");
  other.release();
  expect((await asked).who).toMatch(/^guest:/);
  await machine.close();
  await database.stop();
}, 60_000);
