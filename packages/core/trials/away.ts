// A computer that goes away without a word: how long until its work goes on elsewhere? Needs iptables, and a PostgreSQL over TCP.
// DATABASE_URL=postgres://postgres@127.0.0.1:5518/postgres node trials/away.ts
import { execFileSync, spawn } from "node:child_process";
import { action, createMachine } from "../src/index.ts";

const far = process.argv[2] === "far";
const hold = action({ name: "hold", execute: () => (far ? new Promise(() => {}) : "near") });
const machine = await createMachine({ database: process.env["DATABASE_URL"]!, find: () => hold });
if (far) machine.work();
else {
  const UID = 12345;
  const rule = (how: string) => execFileSync("iptables", [how, "OUTPUT", "-m", "owner", "--uid-owner", `${UID}`, "-j", "DROP"]);
  const other = spawn(process.execPath, [import.meta.filename, "far"], { stdio: "inherit", uid: UID });
  const { id } = await machine.start(hold, null, { who: "ana" });
  while ((await machine.get(id))?.status !== "running") await new Promise((go) => setTimeout(go, 50));
  machine.work();
  await new Promise((go) => setTimeout(go, 1000)); // its connections stand by then
  rule("-A");
  const away = Date.now();
  try {
    const { output } = await machine.settled(id);
    console.log(`"${output}" did it ${(Date.now() - away) / 1000} s after the other went away`);
  } finally {
    rule("-D");
    other.kill("SIGKILL");
    await machine.close();
  }
}
