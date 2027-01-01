import { spawn } from "node:child_process";
import { afterEach, expect, it } from "vitest";
import type { Running } from "../src/try/project.ts";
import { stay } from "../src/try/stay.ts";

/** A small program on a port of its own: what it does with each visitor is said in words. */
async function program(does: string): Promise<Running> {
  const begin = `import { open } from "node:fs/promises"; import { createServer } from "node:http";
    const kept = []; let asked = 0;
    createServer(async ({ url }, answer) => { asked++; ${does}; answer.end('<img src="/soup.jpg?w=2&amp;h=1"><a href="https://elsewhere.example/x">'); })
      .listen(0, function () { console.log(this.address().port); });`;
  const child = spawn(process.execPath, ["--input-type=module", "-e", begin]);
  running.push(child);
  const port = await new Promise<string>((done) => {
    child.stdout.once("data", (said: Buffer) => done(String(said).trim()));
  });
  const lives = () => child.exitCode === null && child.signalCode === null;
  const at = `http://localhost:${port}`;
  return {
    at,
    pid: child.pid as number,
    said: () => "its last words",
    lives,
    stop: async () => {},
  };
}
const running: { kill: () => void }[] = [];
afterEach(() => running.splice(0).forEach((one) => one.kill()));
const wrongOf = async (does: string) => stay(await program(does), ["/", "/two"], 2);

it("finds nothing wrong with a program that stays well", async () => {
  expect(await wrongOf("")).toEqual([]);
});

it("says that it ended by itself, and what it said last", async () => {
  expect(await wrongOf("if (asked > 20) process.exit(1)")).toEqual([
    expect.stringMatching(/^ended by itself after \d+ s with visitors:\nits last words$/),
  ]);
});

it("says what was left open, what failed, and what was never answered", async () => {
  expect(await wrongOf(`if (url === "/two") kept.push(await open("/dev/null"))`)).toEqual([
    expect.stringMatching(/^left \d+ files open after 2 s with visitors$/),
  ]);
  expect(await wrongOf(`if (url.startsWith("/soup.jpg?w=2&h=1")) answer.statusCode = 503`)).toEqual(
    ["/soup.jpg?w=2&h=1: answers 503 to visitors"],
  );
}, 20_000);
