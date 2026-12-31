import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  asProject,
  createMachine,
  type Action,
  type Machine,
  type Model,
} from "@sdk-e/sawhorse-core";
import { createFiles } from "@sdk-e/sawhorse-files";
import type { AddOn } from "sawhorse";
import { incomingMail, type IncomingMailOptions } from "../src/index.ts";

export interface House {
  machine: Machine;
  hand: (letter: string, how?: { to?: string; authorization?: string }) => Promise<Response>;
  /** Reads as the project. */
  see: <T>(work: () => Promise<T>) => Promise<T>;
  things: Map<string, Action | Model>;
  close: () => Promise<void>;
}

/** A project that takes mails, put together as the framework does it. */
export async function build(options: IncomingMailOptions = {}): Promise<House> {
  const all = new Map<string, Action | Model>();
  const machine = await createMachine({
    database: "file:",
    find: (name) => all.get(name) as Action,
  });
  const files = createFiles({
    machine,
    models: () => [],
    place: mkdtempSync(join(tmpdir(), "mails-")),
  });
  const here = { machine, name: "Tools", url: "https://tools.example", things: () => [] };
  const added = await incomingMail(options).begin(here as unknown as Parameters<AddOn["begin"]>[0]);
  for (const one of [...files.models, ...files.actions, ...added.things!]) all.set(one.name, one);
  await machine.apply([...all.values()]);
  machine.work();
  return {
    machine,
    things: all,
    hand: async (letter, { to, authorization = "Bearer secret" } = {}) =>
      added.answer!(
        new Request(`https://tools.example/api/incoming-mail${to ? `?to=${to}` : ""}`, {
          method: "POST",
          headers: { authorization },
          body: letter,
        }),
        undefined as never,
      ),
    see: (work) => machine.read({ who: null }, () => asProject(work)),
    close: () => machine.close(),
  };
}

/** A letter with these lines on top. */
export const letter = (
  heads: Record<string, string>,
  text = "Is the saw free on Friday?",
): string =>
  [
    ...Object.entries({
      From: "Ana Silva <ana@friends.example>",
      To: "help@tools.example",
      Subject: "The saw",
      "Message-ID": "<1@friends.example>",
      Date: "Wed, 30 Dec 2026 09:00:00 +0100",
      ...heads,
    }).map(([name, value]) => `${name}: ${value}`),
    "",
    text,
  ].join("\r\n");

/** One with several parts: each its lines on top, and what is in it. */
export const parts = (type: string, heads: Record<string, string>, ...all: [string, string][]) =>
  letter(
    { "MIME-Version": "1.0", "Content-Type": `${type}; boundary="b"`, ...heads },
    [...all.map(([top, body]) => `--b\r\n${top}\r\n\r\n${body}`), "--b--"].join("\r\n"),
  );
