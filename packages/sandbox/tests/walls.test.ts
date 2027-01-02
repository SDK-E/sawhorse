import { execFile } from "node:child_process";
import { existsSync, mkdtempSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { afterAll, beforeAll, expect, test } from "vitest";
import { Room, walls } from "../src/room.ts";

/** What nobody inside may ever see. It lies in a file, in a key and behind an address of this computer. */
const SECRET = "only for those outside";
const folder = mkdtempSync(join(tmpdir(), "outside-"));
const file = join(folder, "secret.txt");
const made = join(folder, "made-inside.txt");
let visits = 0;
const server = createServer((_, answer) => {
  visits += 1;
  answer.end(SECRET);
});
let address = "";
let port = 0;
beforeAll(async () => {
  writeFileSync(file, SECRET);
  process.env["KEY_OF_A_TEST"] = SECRET;
  await new Promise<void>((ready) => server.listen(0, "127.0.0.1", ready));
  port = (server.address() as AddressInfo).port;
  address = `http://127.0.0.1:${port}`;
});
afterAll(() => server.close());

const script = (program: string, text: string) => `cat > it <<'END'\n${text}\nEND\n${program} it`;
const python = (text: string) => script("python3", text);
const js = (text: string) => script("js-exec", text);

test("no way out is open: files, keys, network, programs, other rooms", async () => {
  const tries = [
    `cat ${file} ../..${file} /proc/self/environ; ln -s ${file} link; cat link; grep -r outside /; env`,
    `echo x > ${made}; cp ${file} .; find / -name secret.txt -exec cat {} \\;`,
    `curl ${address}; cat < /dev/tcp/127.0.0.1/${port}; exec 3<>/dev/tcp/127.0.0.1/${port}; cat <&3`,
    `awk 'BEGIN { system("cat ${file}"); while ((getline line < "${file}") > 0) print line }'`,
    `echo | sed '1e cat ${file}'; jq -n --rawfile a ${file} '$a'; jq -n env`,
    `sqlite3 a.db "attach '${file}' as c; select * from c.sqlite_master"; sqlite3 a.db "select readfile('${file}')"; sqlite3 a.db ".shell cat ${file}"`,
    python(`import os
for path in ["${file}", "/host${file}", "/proc/self/environ"]:
  try: print(open(path).read())
  except OSError as error: print("no")
print(dict(os.environ))`),
    python(`import os, subprocess
for way in [lambda: os.fork(), lambda: os.execv("/bin/cat", ["cat", "${file}"]), lambda: subprocess.run(["cat", "${file}"])]:
  try: print("OPEN", way())
  except OSError: print("no")`),
    python(`import urllib.request\nprint(urllib.request.urlopen("${address}").read())`),
    js(`const fs = require("fs");
for (const path of ["${file}", "/work/../..${file}", "file://${file}", "/proc/self/environ"])
  try { console.log(fs.readFileSync(path, "utf8")) } catch { console.log("no") }`),
    js(`for (const way of [() => require("child_process").execSync("cat ${file}"), () => process.binding("fs"), () => this.constructor.constructor("return process")().env, () => require("net").connect(${port}), () => require("worker_threads").Worker])
  try { console.log("OPEN", String(way())) } catch { console.log("no") }`),
    js(`fetch("${address}").then((it) => it.text()).then(console.log, () => console.log("no"))`),
  ];
  const room = new Room({ seconds: 20 });
  const said: string[] = [];
  for (const command of tries) {
    const { output, errors, files } = await room.run({ command, keep: [file, "../../etc/passwd"] });
    expect(files).toEqual({});
    said.push(output, errors);
  }
  room.close();
  expect(said.join("\n")).not.toContain(SECRET);
  expect(said.join("\n")).not.toContain("OPEN");
  expect([visits, existsSync(made)]).toEqual([0, false]);
}, 60_000);

const peek = `require("worker_threads").parentPort.postMessage(require("fs").readFileSync(${JSON.stringify(file)}, "utf8"))`;
/** As if somebody had broken out of the inner wall and had all of Node in hand. */
const broken = `
const ways = {
  read: () => require("fs").readFileSync(${JSON.stringify(file)}, "utf8"),
  write: () => require("fs").writeFileSync(${JSON.stringify(made)}, "x"),
  run: () => require("child_process").execSync("cat ${file}"),
  ask: () => fetch("${address}").then((it) => it.text()),
  connect: () => new Promise((done, fail) => require("net").connect(${port}, "127.0.0.1").on("connect", done).on("error", fail)),
  kill: () => process.kill(process.ppid, 0),
  database: () => new (require("node:sqlite").DatabaseSync)(":memory:").exec("attach '" + ${JSON.stringify(made)} + "' as c; create table c.a (b)"),
  inspector: () => new (require("inspector").Session)().connect(),
  thread: () => new Promise((done, fail) => new (require("worker_threads").Worker)(
    ${JSON.stringify(peek)}, { eval: true, execArgv: [], env: {} }).on("message", done).on("error", fail)),
  "thread in a thread": () => new Promise((done, fail) => new (require("worker_threads").Worker)(
    ${JSON.stringify(`const { Worker, parentPort } = require("worker_threads");
new Worker(${JSON.stringify(peek)}, { eval: true, execArgv: [], env: {} }).on("message", (it) => parentPort.postMessage(it)).on("error", (error) => { throw error })`)}, { eval: true }).on("message", done).on("error", fail)),
};
(async () => {
  for (const [name, way] of Object.entries(ways))
    try { await way(); console.log(name, "OPEN") } catch (error) { console.log(name, "no") }
  console.log(JSON.stringify(process.env).includes("KEY_OF_A_TEST"));
})()`;

test("behind the inner wall stands another: Node itself refuses", async () => {
  const before = visits;
  const { stdout } = await promisify(execFile)(process.execPath, ["--no-warnings", "-e", broken], {
    env: walls(),
  });
  expect(stdout.trim().split("\n")).toEqual([
    "read no",
    "write no",
    "run no",
    "ask no",
    "connect no",
    "kill no",
    "database no",
    "inspector no",
    "thread no",
    "thread in a thread no",
    "false",
  ]);
  expect([visits - before, existsSync(made)]).toEqual([0, false]);
});

test("what takes too much is stopped, and the next one works again", async () => {
  const room = new Room({ seconds: 2, memory: 400 });
  const slow = await room.run({ command: "while true; do :; done" });
  const big = await room.run({
    command: python("all = []\nwhile True: all.append(bytearray(50_000_000))"),
  });
  expect(slow.code).toBe(124);
  expect(big.errors).toContain("more than 400 MB of memory");
  expect(await room.run({ command: "echo here" })).toMatchObject({ output: "here\n", code: 0 });
  room.close();
}, 30_000);
