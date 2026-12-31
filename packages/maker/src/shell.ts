import { spawn, spawnSync } from "node:child_process";

export interface Outcome {
  ok: boolean;
  output: string;
}

/** Runs a program and gives back what it said, both when it worked and when it did not. */
export function attempt(folder: string, program: string, ...args: string[]): Outcome {
  const done = spawnSync(program, args, { cwd: folder, encoding: "utf8", maxBuffer: 1 << 28 });
  if (done.error) throw done.error;
  return { ok: done.status === 0, output: `${done.stdout}${done.stderr}`.trim() };
}

/** Runs a program that must work. What it wrote to its normal output comes back. */
export function run(folder: string, program: string, ...args: string[]): string {
  const done = spawnSync(program, args, { cwd: folder, encoding: "utf8", maxBuffer: 1 << 28 });
  if (done.error) throw done.error;
  if (done.status !== 0) {
    throw new Problem(`${program} ${args.join(" ")}\n${done.stdout}${done.stderr}`.trim());
  }
  return done.stdout.trim();
}

/** The same as `attempt`, without waiting for one before the next begins. */
export function attemptBeside(
  folder: string,
  program: string,
  ...args: string[]
): Promise<Outcome> {
  return new Promise((resolve, reject) => {
    const child = spawn(program, args, { cwd: folder, stdio: ["ignore", "pipe", "pipe"] });
    let output = "";
    child.stdout.on("data", (piece) => (output += piece));
    child.stderr.on("data", (piece) => (output += piece));
    child.on("error", reject);
    child.on("close", (status) => resolve({ ok: status === 0, output: output.trim() }));
  });
}

/** Something a person or an AI can repair. Shown as a sentence, without a stack. */
export class Problem extends Error {}
