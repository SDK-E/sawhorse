// Kills and freezes programs, cuts their connections, and kills the database itself, while chains run. Then: did all finish, and is anything lost or double?
// bash trials/pg.sh new; DATABASE_URL="postgres://postgres@localhost/postgres?host=%2Fvar%2Ftmp%2Fproof-pg" node trials/kills.ts 1500 40 2
import { execFileSync, spawn, type ChildProcess } from "node:child_process";
import { action, createMachine } from "../src/index.ts";

const [chains = 1500, kills = 40, crashes = 2] = process.argv.slice(2).map(Number);
const nap = (ms: number) => new Promise((go) => setTimeout(go, ms));
const machine = await createMachine({ database: process.env["DATABASE_URL"]!, find: () => undefined });
const count = async (text: string) => Number((await machine.rows<{ c: number }>(text))[0]?.c);
await machine.rows("create table repair (id text primary key, owner text)");
await machine.rows("create table world (key text)");
await machine.rows("select sawhorse.guard('repair')");

const programs = new Set<ChildProcess>();
const begin = () => {
  const made = spawn(process.execPath, ["trials/program.ts"], { stdio: ["ignore", "ignore", "inherit"] });
  programs.add(made);
  made.on("exit", () => programs.delete(made));
};
for (let i = 0; i < 4; i++) begin();
const yes = setInterval(async () => {
  const asked = await machine.rows<{ id: string; who: string }>("select id, who from sawhorse.call where status = 'waiting' and name = 'leaf:ask'").catch(() => []);
  for (const { id, who } of asked) await machine.answer(id, true, { who }).catch(() => {});
}, 300);
const chain = action({ name: "chain", execute: () => {} });
const seconds = kills * 0.3;
// Everybody begins as a guest and signs in somewhere in the middle, while their calls run.
const signedIn = new Set<number>();
const whoIs = (n: number) => (signedIn.has(n) ? `p${n}` : `guest:p${n}`);
const signIn = async (n: number) => {
  while (!(await machine.become(`guest:p${n}`, `p${n}`).then(() => true, () => false))) await nap(50);
  signedIn.add(n);
};
for (let n = 0; n < 20; n++) setTimeout(() => void signIn(n), Math.random() * seconds * 1000);
const people = Array.from({ length: 10 }, async (_, person) => {
  for (let n = person; n < chains; n += 10) {
    while (!(await machine.start(chain, { n }, { who: whoIs(n % 20), key: `c${n}` }).catch(() => undefined))) await nap(100);
    await nap((seconds * 10_000) / chains);
  }
});
const start = Date.now();
for (let k = 1; k <= kills; k++) {
  await nap(200 + Math.random() * 200);
  [...programs][Math.floor(Math.random() * programs.size)]?.kill("SIGKILL");
  begin();
  if (k % 4 === 0) {
    const frozen = [...programs][0];
    frozen?.kill("SIGSTOP");
    setTimeout(() => frozen?.kill("SIGCONT"), 3000 + Math.random() * 4000); // some wake after their patience
  }
  if (k % 3 === 0)
    await machine.rows("select pg_terminate_backend(pid) from pg_stat_activity where backend_type = 'client backend' and application_name <> 'outside' and pid <> pg_backend_pid() and random() < 0.3").catch(() => []);
  if (k % Math.ceil(kills / crashes) === 0) for (const how of ["stop", "start"]) execFileSync("bash", ["trials/pg.sh", how]);
}
await Promise.all(people);
const last = Date.now();
const open = () => count("select count(*) c from sawhorse.call where status in ('queued', 'running', 'waiting')").catch(() => -1);
while ((await open()) !== 0 && Date.now() - last < 40_000) await nap(200);
clearInterval(yes);
for (let n = 0; n < 20; n++) await signIn(n); // what came in the moment between, as the next page does it
const report = {
  chains, kills, crashes,
  underFire: `${(last - start) / 1000} s`,
  finishedAfter: `${(Date.now() - last) / 1000} s`,
  open: await open(),
  done: await count("select count(*) c from sawhorse.call where name = 'chain' and status = 'done'"),
  saved: await count("select count(*) c from repair"),
  wrongOwner: await count("select count(*) c from repair where owner <> 'p' || (substr(id, 2)::int % 20)"),
  outsideTwice: await count("select count(*) c from (select key from world group by key having count(*) > 1) x"),
};
console.log(report);
for (const one of programs) one.kill("SIGKILL");
process.exit(report.done === chains && report.saved === chains * 2 && report.open === 0 ? 0 : 1);
