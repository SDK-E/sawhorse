// The whole thing from outside, over HTTP only: people talk to an agent on three programs while programs and the database are killed.
// bash ../core/trials/pg.sh new; DATABASE_URL="postgres://postgres@localhost/postgres?host=/var/tmp/proof-pg" node trials/outside.ts <project> 200 25 1
import { execFileSync, spawn, type ChildProcess } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { join } from "node:path";

const [project = "", ...numbers] = process.argv.slice(2);
const [people = 200, kills = 25, crashes = 1] = numbers.map(Number);
const PORTS = [4101, 4102, 4103];
const nap = (ms: number) => new Promise((go) => setTimeout(go, ms));

// The outside company. It keeps every order with the key it came with.
const orders: { key: string; seat: string }[] = [];
const company = createServer((request, response) => {
  let text = "";
  request.on("data", (piece) => (text += piece));
  request.on("end", () => {
    orders.push({ key: String(request.headers["idempotency-key"]), seat: text });
    setTimeout(() => response.end("{}"), Math.random() * 40);
  });
}).listen(4100);

mkdirSync(join(project, "src/tools"), { recursive: true });
writeFileSync(
  join(project, "src/tools/book-seat.ts"),
  `import { tool, z } from "sawhorse";
export const bookSeat = tool({
  name: "book-seat", description: "Books a seat", needsApproval: true,
  inputSchema: z.object({ seat: z.number() }),
  execute: async ({ seat }, { key, who }) => {
    await fetch("http://localhost:4100", { method: "POST", headers: { "idempotency-key": key }, body: String(seat) });
    return { seat, who };
  },
});`,
);
writeFileSync(
  join(project, "src/agents/desk.ts"),
  `import { agent } from "sawhorse";
import { bookSeat } from "../tools/book-seat.ts";
export const desk = agent({ name: "desk", model: "stand-in", tools: { bookSeat } });`,
);
execFileSync(process.execPath, ["node_modules/sawhorse/dist/cli.js", "build"], { cwd: project });

const programs = new Map<number, ChildProcess>();
const begin = (port: number) => {
  const made = spawn(process.execPath, ["dist/server.js"], {
    cwd: project,
    env: { ...process.env, PORT: String(port), ANTHROPIC_API_KEY: "none" },
    stdio: ["ignore", "ignore", "ignore"],
  });
  programs.set(port, made);
  // As a server's own keeper would: what ended is begun again.
  made.on("exit", () => setTimeout(() => programs.get(port) === made && begin(port), 300));
};
PORTS.forEach(begin);

interface Seen {
  id: string;
  name: string;
  who: string;
  status: string;
  output: any;
  trouble: string | null;
}
/** Asks one of the three, and another one when that one is gone. The same key each time. */
async function ask(guest: string, path: string, body?: unknown, key = ""): Promise<any> {
  for (;;) {
    const port = PORTS[Math.floor(Math.random() * PORTS.length)];
    const response = await fetch(`http://localhost:${port}${path}`, {
      headers: { cookie: `guest=${guest}`, "content-type": "application/json", "idempotency-key": key },
      signal: AbortSignal.timeout(5000),
      ...(body !== undefined && { method: "POST", body: JSON.stringify(body) }),
    }).catch(() => undefined);
    if (response?.ok) return response.json().catch(() => undefined);
    if (response && response.status < 500) return undefined;
    await nap(100);
  }
}
const guestOf = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
let seenByOthers = 0;

/** Asks for a seat, says yes, waits for the answer, and asks a second time in the same conversation. */
async function person(n: number): Promise<Seen[]> {
  await nap(((kills * 700) / people) * n);
  const answers: Seen[] = [];
  for (const turn of [1, 2]) {
    const seat = n * 10 + turn;
    const { id } = await ask(guestOf(n), "/api/agents/desk", { message: `Book seat ${seat}`, threadId: "t" }, `${turn}`);
    if (await ask(guestOf(n + 1000), `/api/calls/${id}`)) seenByOthers += 1;
    for (;;) {
      const tree: Seen[] = (await ask(guestOf(n), `/api/calls/${id}`)) ?? [];
      const question = tree.find(({ status, name }) => status === "waiting" && name.includes(":"));
      if (question) await ask(guestOf(n), `/api/calls/${question.id}/answer`, { yes: true });
      if (tree[0] && ["done", "failed"].includes(tree[0].status)) {
        answers.push(tree[0]);
        break;
      }
      await nap(300);
    }
  }
  return answers;
}

const start = Date.now();
const all = Promise.all(Array.from({ length: people }, (_, n) => person(n)));
for (let k = 1; k <= kills; k++) {
  await nap(500 + Math.random() * 400);
  programs.get(PORTS[k % PORTS.length]!)?.kill("SIGKILL");
  if (k % Math.ceil(kills / crashes) === 0)
    for (const how of ["stop", "start"]) execFileSync("bash", [join(import.meta.dirname, "../../core/trials/pg.sh"), how]);
}
const last = Date.now();
const answers = (await Promise.race([all, nap(45_000).then(() => [])])).flat();
const seats = new Map<string, Set<string>>();
for (const { seat, key } of orders) seats.set(seat, (seats.get(seat) ?? new Set()).add(key));
const report = {
  people, kills, crashes,
  answered: answers.length,
  failed: answers.filter(({ status }) => status === "failed").map(({ trouble }) => trouble),
  wrongAnswer: answers.filter(({ output }) => !/"seat":\d+/.test(output?.text ?? "")).length,
  finishedAfter: `${(Date.now() - last) / 1000} s of ${(Date.now() - start) / 1000} s`,
  seatsBooked: seats.size,
  seatsWithTwoKeys: [...seats.values()].filter((keys) => keys.size > 1).length,
  ordersSentAgainWithTheSameKey: orders.length - seats.size,
  seenByOthers,
};
console.log(report);
for (const [port, one] of programs) {
  programs.delete(port);
  one.kill("SIGKILL");
}
company.close();
process.exit(report.answered === people * 2 && report.failed.length === 0 && report.seatsWithTwoKeys === 0 && seenByOthers === 0 ? 0 : 1);
