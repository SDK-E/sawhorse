#!/usr/bin/env node
import { parseArgs } from "node:util";
import { SawhorseError } from "@sdk-e/sawhorse-core";
import { repairOf } from "./errors.ts";
import { bold, dim, good, NO } from "./terminal.ts";

const OPTIONS = {
  port: { type: "string" },
  thread: { type: "string" },
  json: { type: "boolean" },
  yes: { type: "boolean" },
  no: { type: "boolean" },
  watch: { type: "boolean" },
  fresh: { type: "boolean" },
  back: { type: "boolean" },
  from: { type: "string" },
  times: { type: "string" },
  model: { type: "string" },
  template: { type: "string", short: "t" },
  "no-install": { type: "boolean" },
  write: { type: "boolean" },
  help: { type: "boolean", short: "h" },
} as const;

const given = () => parseArgs({ options: OPTIONS, allowPositionals: true });
export type Options = ReturnType<typeof given>["values"];
interface Command {
  use: string;
  does: string;
  /** Gives the exit code, or nothing when the program goes on. */
  run: (words: string[], options: Options) => Promise<number | void>;
}
const root = process.cwd();
const need = (word: string | undefined, what: string): string => {
  if (word) return word;
  throw new SawhorseError("invalid_input", `Say ${what}.`);
};

// Each loads its own code only when it is called: `start` must not load a bundler.
const COMMANDS: Readonly<Record<string, Command>> = {
  new: {
    use: "new <folder> [--template web|agent|api|site|empty] [--no-install]",
    does: "a new project that runs as it is; without a template it asks what you are building",
    run: async ([folder], { template, yes, ...options }) =>
      (await import("./commands/new.ts")).create(need(folder, "the name of the folder"), {
        template: template ?? (yes ? "web" : undefined),
        install: !options["no-install"],
      }),
  },
  dev: {
    use: "dev [--port 3000]",
    does: "runs the project; a change is there at once",
    run: async (_, { port }) => {
      const running = await (
        await import("./commands/dev.ts")
      ).dev(root, port ? { port: Number(port) } : {});
      for (const signal of ["SIGINT", "SIGTERM"] as const)
        process.once(signal, () => void running.close().then(() => process.exit(0)));
    },
  },
  list: {
    use: "list [--json]",
    does: "all that was found, with its file",
    run: async (_, { json }) => (await import("./commands/list.ts")).list(root, json === true),
  },
  make: {
    use: "make <kind> <name>",
    does: "a new file in its folder",
    run: async ([kind, name]) =>
      (await import("./commands/make.ts")).make(
        root,
        need(kind, "what: list, agent, tool, action, model, page, job, listener, workflow or part"),
        need(name, "its name"),
      ),
  },
  docs: {
    use: "docs [words]",
    does: "a page of the documentation, or what is said about something",
    run: async (words) => (await import("./commands/docs.ts")).docs(words, root),
  },
  tidy: {
    use: "tidy [helper] [--write] [--json]",
    does: "code that a helper does in one call; --write changes what means exactly the same",
    run: async ([name], { write, json }) =>
      (await import("./commands/tidy.ts")).tidy(root, {
        name,
        write: write === true,
        json: json === true,
      }),
  },
  chat: {
    use: 'chat <agent> "<message>" [--thread <name>] [--yes|--no] [--json]',
    does: "talks to an agent; the same --thread goes on with a conversation, --yes or --no answers its questions",
    run: async ([name, ...words], options) =>
      (await import("./commands/ask.ts")).chat(
        root,
        need(name, "which agent"),
        need(words.join(" "), "what to tell it"),
        options,
      ),
  },
  run: {
    use: "run <tool|action> '<json>' [--yes|--no] [--json]",
    does: "does one thing, to try it",
    run: async ([name, input = "{}"], options) =>
      (await import("./commands/ask.ts")).run(root, need(name, "what to run"), input, options),
  },
  test: {
    use: "test [words] [--watch]",
    does: "runs the tests in tests/ and src/, each file on a database of its own",
    run: async (words, { watch }) =>
      (await import("./commands/test.ts")).test(root, words, watch === true),
  },
  eval: {
    use: "eval [name] [--times 3] [--model <maker/model>]",
    does: "finds out how good your agents are, as src/evals says, and what became worse",
    run: async (words, { times = "1", model }) =>
      (await import("./commands/eval.ts")).evals(root, words, { times: Number(times), model }),
  },
  replay: {
    use: "replay [number] [--times 3] [--model <maker/model>]",
    does: "has an agent answer once more, as it is now, what it was asked; no tool does anything",
    run: async ([id], { times = "1", model }) =>
      (await import("./commands/replay.ts")).replay(root, id, { times: Number(times), model }),
  },
  seed: {
    use: "seed [--fresh]",
    does: "fills the data you build with, as src/seed.ts says; --fresh empties the models first",
    run: async (_, { fresh }) =>
      (await import("./commands/workshop.ts")).seed(root, fresh === true),
  },
  console: {
    use: 'console ["<line>"]',
    does: "works with your models, actions and agents, line by line",
    run: async (words) => (await import("./commands/workshop.ts")).workbench(root, words.join(" ")),
  },
  doctor: {
    use: "doctor [--json]",
    does: "what is missing before it can go live, with its repair",
    run: async (_, { json }) => (await import("./commands/doctor.ts")).doctor(root, json === true),
  },
  ship: {
    use: "ship [<user@server> <address>] [--back] [--yes]",
    does: "puts it on a server of yours; the first time say which one and the address, --back takes the version before",
    run: async (words, options) => (await import("./commands/ship.ts")).ship(root, words, options),
  },
  live: {
    use: "live [run <name> '<json>']",
    does: "what your live project does next and what went wrong there; run does one job or action there, now",
    run: async (words) => (await import("./commands/ship.ts")).askLive(root, words),
  },
  upgrade: {
    use: "upgrade [version]",
    does: "takes the project to the newest version, says what changed for it, and changes what it can",
    run: async ([version], { from }) => {
      const { arrive, upgrade } = await import("./commands/upgrade.ts");
      return from ? arrive(root, from) : upgrade(root, version);
    },
  },
  migrate: {
    use: "migrate [--yes] [--json]",
    does: "what the models change in the tables of DATABASE_URL; --yes does it",
    run: async (_, options) => {
      const { things } = await (await import("./load.ts")).loadOnce(root);
      const { migrate } = await import("./migrate.ts");
      return migrate(process.env["DATABASE_URL"], things, options);
    },
  },
  build: {
    use: "build",
    does: "one folder, dist, that runs on any server",
    run: async () => (await import("./commands/build.ts")).build(root),
  },
  start: {
    use: "start [--port 3000]",
    does: "runs what was built",
    run: async (_, { port }) => (await import("./commands/start.ts")).start(root, port),
  },
};

/** What stands above the first command of a group. */
const ABOVE: Readonly<Record<string, string>> = {
  new: "Build",
  chat: "Try",
  doctor: "Go live",
};

/** One short line for each command. What a command takes is said by `sawhorse run --help`. */
function help(): void {
  const wide = Math.max(...Object.keys(COMMANDS).map((name) => name.length));
  for (const [name, { does }] of Object.entries(COMMANDS)) {
    if (ABOVE[name]) console.log(`\n  ${bold(ABOVE[name])}`);
    console.log(`    ${good(name.padEnd(wide))}  ${does.split(";")[0]}`);
  }
  console.log(`\n  ${dim("What a command takes: sawhorse run --help")}\n`);
}

try {
  const { values, positionals } = given();
  const [name = "help", ...words] = positionals;
  const command = COMMANDS[name];
  if (command && !values.help) {
    const code = await command.run(words, values);
    if (code !== undefined) process.exit(code);
  } else if (command) console.log(`\n  sawhorse ${bold(command.use)}\n\n  ${command.does}\n`);
  else if (name === "help") help();
  else {
    const { meant } = await import("@sdk-e/sawhorse-core/http");
    const hint = meant(name, Object.keys(COMMANDS)) || " All of them: sawhorse help";
    throw new SawhorseError("not_found", `There is no command ${name}.${hint}`);
  }
} catch (error) {
  const repair = repairOf(error);
  console.error(repair ? `  ${NO} ${repair}` : error);
  process.exit(1);
}
