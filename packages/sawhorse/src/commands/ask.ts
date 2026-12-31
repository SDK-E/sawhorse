import { randomUUID } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { createInterface } from "node:readline/promises";
import { setTimeout as wait } from "node:timers/promises";
import { SawhorseError, type Call } from "@sdk-e/sawhorse-core";
import type { Options } from "../cli.ts";
import { dev, ADDRESS_FILE } from "./dev.ts";
import { guestOf } from "./guest.ts";
import { dim, NO, YES } from "../terminal.ts";

type Ask = <T>(path: string, body?: unknown) => Promise<T>;
const isOver = ({ status }: Call): boolean => status === "done" || status === "failed";
const isQuestion = ({ status, name }: Call): boolean => status === "waiting" && name.includes(":");

/** `sawhorse chat`: talks to an agent and prints what it does. */
export const chat = (
  root: string,
  name: string,
  message: string,
  options: Options,
): Promise<number> =>
  withProject(root, async (ask) => {
    const call = await ask<Call>(`/api/agents/${name}`, {
      message,
      threadId: options.thread ?? randomUUID(),
    });
    return follow(ask, call, options);
  });

/** `sawhorse run`: does one tool or action. */
export const run = (root: string, name: string, input: string, options: Options): Promise<number> =>
  withProject(root, async (ask) => {
    let given: unknown;
    try {
      given = JSON.parse(input);
    } catch {
      throw new SawhorseError("invalid_input", `The input is JSON: '{"count": 2}', not ${input}.`);
    }
    return follow(ask, await ask<Call>(`/_dev/run/${name}`, given), options);
  });

/** Uses the project that runs in `sawhorse dev`, or starts it for a moment: only one program can have the data open. */
export async function withProject(
  root: string,
  work: (ask: Ask) => Promise<number>,
): Promise<number> {
  const guest = guestOf(root);
  const asking =
    (url: string): Ask =>
    async (path, body) => {
      const response = await fetch(`${url}${path}`, {
        headers: {
          cookie: `guest=${guest}`,
          "x-terminal": guest,
          "content-type": "application/json",
        },
        ...(body !== undefined && { method: "POST", body: JSON.stringify(body) }),
      });
      const said = await response.json();
      if (!response.ok) throw new SawhorseError(said.error.code, said.error.message);
      return said;
    };
  const sign = join(root, ADDRESS_FILE);
  const url = existsSync(sign) ? readFileSync(sign, "utf8") : undefined;
  if (
    url &&
    (await fetch(`${url}/healthz`).then(
      ({ ok }) => ok,
      () => false,
    ))
  )
    return work(asking(url));
  const own = await dev(root, { port: 0, quiet: true });
  try {
    return await work(asking(own.url));
  } finally {
    await own.close();
  }
}

/** Prints each step when it is done, asks what waits for a yes, and ends with the answer. */
async function follow(ask: Ask, { id }: Call, options: Options): Promise<number> {
  const told = new Set<string>();
  for (;;) {
    // This address shows every call, also that of a job, which belongs to no person.
    const tree = await ask<Call[]>(`/_dev/calls/${id}`);
    const [call, ...steps] = tree;
    for (const step of steps.filter((one) => !told.has(one.id))) {
      if (isQuestion(step))
        await ask(`/api/calls/${step.id}/answer`, {
          yes: await isYes(step, options),
        });
      else if (!isOver(step)) continue;
      else if (!options.json && !step.name.includes(":")) console.log(lineFor(step));
      told.add(step.id);
    }
    if (call && isOver(call)) {
      console.log(options.json ? JSON.stringify(tree, null, 2) : endOf(call));
      return call.status === "done" ? 0 : 1;
    }
    await wait(60);
  }
}

const lineFor = ({ name, input, output, trouble }: Call): string =>
  `  ${trouble ? NO : YES} ${name} ${dim(JSON.stringify(input))} → ${trouble ?? JSON.stringify(output)}`;
const endOf = ({ trouble, output }: Call): string =>
  trouble
    ? `  ${NO} ${trouble}`
    : ((output as { text?: string } | null)?.text ?? JSON.stringify(output, null, 2));

const isYes = async (step: Call, { yes, no }: Options): Promise<boolean> =>
  yes ?? (no ? false : askPerson(step));

async function askPerson({ name, input }: Call): Promise<boolean> {
  const what = `${name.split(":")[0]} ${JSON.stringify(input)}`;
  if (!process.stdin.isTTY)
    throw new SawhorseError(
      "not_configured",
      `It waits for a yes: ${what}. Add --yes or --no, or answer it in the window.`,
    );
  const lines = createInterface({ input: process.stdin, output: process.stdout });
  const said = await lines.question(`  ${what}\n  Is that right? (y/n) `);
  lines.close();
  return /^y/i.test(said);
}
