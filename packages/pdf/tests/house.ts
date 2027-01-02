import { SawhorseError } from "sawhorse";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  action,
  createMachine,
  field,
  model,
  type Action,
  type Machine,
  type Model,
} from "@sdk-e/sawhorse-core";
import { createFiles } from "@sdk-e/sawhorse-files";
import type { AddOn } from "sawhorse";
import { extractText } from "unpdf";
import { pdf, type PdfAddOnOptions } from "../src/index.ts";

/** Invoices that only their owner reads, with lines. */
export const invoice = model({
  name: "invoice",
  read: "own",
  fields: {
    number: field.text(),
    to: field.text(),
    day: field.date(),
    photo: field.file().optional(),
  },
});
export const line = model({
  name: "line",
  read: "own",
  fields: { invoice: field.link(invoice), says: field.text(), price: field.money("EUR") },
});

/** The smallest picture. */
export const PIXEL = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
  "base64",
);

/** What stands on each page, as a reader copies it. */
export const textOf = async (file: Uint8Array): Promise<string[]> =>
  // The reader takes the bytes for itself.
  (await extractText(new Uint8Array(file))).text;

/** An empty project with a folder `public`, where the program then stands. */
export function stand(files: Record<string, Uint8Array | string>): void {
  const root = mkdtempSync(join(tmpdir(), "pdf-"));
  mkdirSync(join(root, "public"));
  writeFileSync(join(root, "secret.txt"), "secret");
  for (const [name, content] of Object.entries(files))
    writeFileSync(join(root, "public", name), content);
  process.chdir(root);
}

export interface House {
  ask: (
    path: string,
    how?: { who?: string; method?: string; actions?: string[] },
  ) => Promise<Response>;
  /** Runs this as this person. */
  run: (work: () => Promise<unknown>, who?: string) => Promise<any>;
  close: () => Promise<void>;
}
/** A project with papers, put together as the framework does it. */
export async function build(options: PdfAddOnOptions): Promise<House> {
  let work: () => Promise<unknown>;
  const run = action({ name: "run", description: "", execute: async () => work() }) as Action;
  const models = [invoice, line] as unknown as Model[];
  let files: ReturnType<typeof createFiles> | undefined;
  const machine: Machine = await createMachine({
    database: "memory:",
    find: (name) => [run, ...(files?.actions ?? [])].find((one) => one.name === name),
  });
  files = createFiles({
    machine,
    models: () => models,
    place: mkdtempSync(join(tmpdir(), "pdf-")),
  });
  await machine.apply([...models, run, ...files.models, ...files.actions]);
  await files.guard();
  machine.work();
  const here = { machine, name: "Shop", url: "https://shop.example", things: () => [] };
  const { answer } = await pdf(options).begin(here as unknown as Parameters<AddOn["begin"]>[0]);
  return {
    ask: (path, { who = "ann", method = "GET", actions } = {}) =>
      answer!(
        new Request(`https://shop.example/api/pdf${path}`, { method }),
        (async (...may: string[]) => (
          mayCome(actions, may),
          {
            who,
            ...(actions && { actions }),
          }
        )) as never,
      ) as Promise<Response>,
    run: async (does, who = "ann") => {
      work = does;
      const { id } = await machine.start(run, {}, { who });
      const { status, trouble, output } = await machine.settled(id);
      if (status === "failed") throw new Error(trouble ?? "");
      return output;
    },
    close: async () => void (await machine.close?.()),
  };
}

/** As the framework does it: the key of a program gets in only with a name that the address says. */
function mayCome(actions: readonly string[] | undefined, may: string[]): void {
  if (actions && !actions.some((one) => may.includes(one)))
    throw new SawhorseError("forbidden", `This key is not for ${may.join(", ") || "this"}.`);
}
