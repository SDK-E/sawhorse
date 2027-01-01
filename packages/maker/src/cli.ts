#!/usr/bin/env node
import { setGlobalProxyFromEnv } from "node:http";
import { parseArgs } from "node:util";
import { check } from "./commands/check.ts";
import { joinForCheck } from "./commands/join.ts";
import { land, landFirst } from "./commands/land.ts";
import { host, newPart } from "./commands/new-part.ts";
import { mirror } from "./commands/mirror.ts";
import { publish } from "./commands/publish.ts";
import { send } from "./commands/send.ts";
import { tryOut } from "./commands/try.ts";
import { alike, take } from "./commands/take.ts";
import { reportRed } from "./report.ts";
import { Repository } from "./repository.ts";
import { Problem } from "./shell.ts";

const { values: options, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    help: { type: "boolean", short: "h", default: false },
    floor: { type: "string" },
    says: { type: "string" },
    here: { type: "boolean", default: false },
    repair: { type: "boolean", default: false },
    try: { type: "boolean", default: false },
    pictures: { type: "string" },
    why: { type: "string", default: "" },
    base: { type: "string", default: "" },
    head: { type: "string", default: "" },
  },
});
const [command = "help", ...rest] = positionals;
const here = () => new Repository(process.cwd());

interface Command {
  says: string;
  /** The page of the plan that asked for it. Without one, it does not belong here. */
  askedBy: string;
  run(): Promise<void> | void;
}

const commands: Record<string, Command> = {
  new: {
    says: 'part <name> --floor <n> --says "<one line>" [--here]   a new part, up to its first version',
    askedBy: "architecture 6",
    run() {
      const [kind, part] = rest;
      if (kind !== "part" || !part || !options.floor || !options.says)
        throw new Problem(`maker new ${this.says}`);
      return newPart({ part, floor: Number(options.floor), says: options.says }, options.here);
    },
  },
  check: {
    says: "[--repair]   all rules and tests of this repository",
    askedBy: "architecture 6",
    // The machine also opens it as a stranger would: nothing is landed or published without.
    run: async () => {
      await check(here(), options.repair);
      if (process.env["MAKER_PULL"]) await tryOut(here());
    },
  },
  try: {
    says: "[project ...] [--pictures <folder>]   opens every starter and trial project in a browser, with this version as a stranger installs it",
    askedBy: "the owner, 1 January 2027: two versions went out with pages that came empty",
    run: () => tryOut(here(), rest, options.pictures),
  },
  send: {
    says: '"feat: <what>" [--why "<text>"]   sends this branch and waits until it is landed or red',
    askedBy: "architecture 7 (an AI reads failures only)",
    run: () => send(here(), { title: rest[0] ?? "", why: options.why }),
  },
  take: {
    says: "[part ...]   the newest version of these parts, or of all those taken already",
    askedBy: "architecture 3",
    run: () => take(here(), rest),
  },
  alike: {
    says: "   writes again the files that all repositories have in common",
    askedBy: "architecture 2",
    run: () => alike(here()),
  },
  host: {
    says: "   gives this repository its place on the code host, with its walls, and its first version",
    askedBy: "architecture 2 (nobody sets one up by hand)",
    run: () => host(here()),
  },
  join: {
    says: "<number>   (machine) lays a change on the newest main",
    askedBy: "base 23",
    run: () => joinForCheck(here(), rest[0] ?? ""),
  },
  land: {
    says: "[number --base <commit> --head <commit>]   (machine) puts a tested change on main and publishes it",
    askedBy: "base 23",
    run: () =>
      rest[0]
        ? land(here(), rest[0], { base: options.base, head: options.head })
        : landFirst(here()),
  },
  publish: {
    says: "   (machine) builds this version and gives it to the registry",
    askedBy: "architecture 3.6",
    run: () => publish(here()),
  },
  mirror: {
    says: "[--try]  (machine) gives this version to everybody: the public copy, and from there npm",
    askedBy: "the owner, 31 December 2026: the framework is open source",
    run: () => mirror(here(), { tries: options.try }),
  },
};

function help(): void {
  for (const [name, { says }] of Object.entries(commands)) console.log(`maker ${name} ${says}`);
}

setGlobalProxyFromEnv();
try {
  await ((options.help ? undefined : commands[command]) ?? { run: help }).run();
} catch (error) {
  if (!(error instanceof Problem)) throw error;
  console.error(error.message);
  const pull = process.env["MAKER_PULL"];
  if (pull) await reportRed(here().part, pull, process.env["MAKER_HEAD"] ?? "", error.message);
  process.exitCode = 1;
}
