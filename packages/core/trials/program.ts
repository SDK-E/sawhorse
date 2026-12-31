// One program that works, for kills.ts to kill.
import pg from "pg";
import { action, createMachine, sql, tool, type Action } from "../src/index.ts";

const outside = new pg.Pool({ connectionString: process.env["DATABASE_URL"]!, max: 2, application_name: "outside" }); // a company, whose line is not ours to mend
outside.on("error", () => {});
const nap = () => new Promise((go) => setTimeout(go, Math.random() * 20));

const leaf = tool({
  name: "leaf",
  needsApproval: ({ n }: { n: number }) => n % 10 === 0,
  execute: async ({ n }: { n: number }, { who }) => {
    await sql("insert into repair (id, owner) values ($1, $2)", [`r${n}`, who]);
    await nap();
    return n;
  },
});
const chain = action({
  name: "chain",
  execute: async ({ n }: { n: number }, context) => {
    await context.step("order", async (key) => {
      await outside.query("insert into world values ($1)", [key]);
      await nap();
    });
    const got = await context.call(leaf, { n });
    await context.sleep("rest", 50);
    await context.step("note", () => sql("insert into repair (id, owner) values ($1, $2)", [`s${n}`, context.who]));
    return got;
  },
});
const all: Action[] = [leaf, chain];
const machine = await createMachine({
  database: process.env["DATABASE_URL"]!,
  find: (name) => all.find((one) => one.name === name),
  patience: 4000,
});
machine.work();
