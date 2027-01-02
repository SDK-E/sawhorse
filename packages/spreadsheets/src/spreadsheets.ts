import { join } from "node:path";
import { action, SawhorseError, z, type Action, type AddOn, type Model } from "sawhorse";
import { readSpreadsheet } from "./cells.ts";
import { check, namesIn, together, type Checked, type Wrong, type WrongLine } from "./check.ts";
import { toCsv, toExcel } from "./write.ts";

/** What may be done with files. */
export interface SpreadsheetOptions {
  /** The actions that people may fill with a file, one line after the other: `["add-member"]`. Their `limit` doesn't count there. */
  fill?: readonly string[];
  /** The biggest file, in bytes. Left out: 10 MB. */
  maxSize?: number;
  /** The most lines of one file. Left out: 10,000. */
  maxLines?: number;
}
type Host = Parameters<AddOn["begin"]>[0];
/** Who asks. The key of a program gets in only with one of these names. */
type WhoAsks = (...may: string[]) => Promise<Sender>;
type Sender = Awaited<
  ReturnType<Parameters<NonNullable<Awaited<ReturnType<AddOn["begin"]>>["answer"]>>[1]>
>;

/** More than this is work for a program, not for a sheet. */
const MOST = 100_000;
/** How many lines are kept at the same time. */
const TOGETHER = 20;
const TYPES = {
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  csv: "text/csv; charset=utf-8",
};

/** What is asked of it, by name. */
const nothing = (): Error => new SawhorseError("not_found", "There is nothing at this address.");
const madeOf = (here: Host, kind: string, name: string) => {
  const found = here.things().find((one) => one.kind === kind && one.name === name);
  if (!found) throw nothing();
  return found;
};
const mustMay = ({ actions }: Sender, name: string): void => {
  if (actions && !actions.includes(name))
    throw new SawhorseError("forbidden", `This key is not for ${name}.`);
};

/** `/api/spreadsheets/member.xlsx?options={"where":{…}}`: what this person may see of a model. */
async function write(here: Host, asker: Sender, url: URL, name: string, kind: "xlsx" | "csv") {
  const model = madeOf(here, "model", name).made as Model;
  mustMay(asker, `list-${name}`);
  const { where, order, columns } = optionsOf(url);
  const zone = url.searchParams.get("zone") ?? undefined;
  const rows = await here.machine.read(asker, () =>
    model.list({ names: true, limit: MOST + 1, ...(where && { where }), ...(order && { order }) }),
  );
  if (rows.length > MOST)
    throw new SawhorseError("invalid_input", `These are more than ${MOST} lines. Take fewer.`);
  const how = { of: model, zone, ...(columns && { columns }) };
  const file = kind === "csv" ? toCsv(rows, how) : await toExcel(rows, how);
  return new Response(file, {
    headers: {
      "content-type": TYPES[kind],
      "content-disposition": `attachment; filename="${name}-${new Date().toISOString().slice(0, 10)}.${kind}"`,
      "cache-control": "private, no-store",
    },
  });
}
const OPTIONS = z.object({
  where: z.record(z.string(), z.unknown()).optional(),
  order: z.string().optional(),
  columns: z.array(z.string()).optional(),
});
function optionsOf({ searchParams }: URL): z.infer<typeof OPTIONS> {
  const said = searchParams.get("options");
  const given = OPTIONS.safeParse(said === null ? {} : parsed(said));
  if (given.success) return given.data;
  throw new SawhorseError("invalid_input", 'options is JSON: { "where": { … }, "order": "name" }.');
}
const parsed = (text: string): unknown => {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
};

/** The name of the action that keeps what a file holds for another. */
const taking = (name: string): string => `${name}-from-a-file`;
/** What a page is told while the lines are kept, and after. */
export interface Filled {
  added: number;
  wrong: Wrong[];
}
/** Keeps each line by the action it was made for, as a call of its own: with its history, and nothing is lost or twice when the program dies. */
const takes = (here: Host, name: string): Action => {
  const one = () => madeOf(here, "action", name).made as Action;
  return action({
    name: taking(name),
    description: `Does ${name} once for each line of a file`,
    roles: () => one().roles,
    inputSchema: z.object({
      lines: z.array(z.object({ line: z.int(), input: z.record(z.string(), z.unknown()) })),
    }),
    execute: async ({ lines }, context): Promise<Filled> => {
      const wrong: WrongLine[] = [];
      for (let at = 0; at < lines.length; at += TOGETHER) {
        const some = lines.slice(at, at + TOGETHER);
        const came = await context.calls(
          some.map(({ line, input }) => ({ action: one(), input, key: `line ${line}` })),
        );
        came.forEach((it, i) => {
          if (it instanceof Error) wrong.push({ line: some[i]!.line, message: it.message });
        });
      }
      return { added: lines.length - wrong.length, wrong: together(wrong).slice(0, 100) };
    },
  });
};
/** Who may not do it isn't told what is in a file either: the names of others could be tried out. */
async function mustDo({ machine }: Host, { who, agent }: Sender, { roles }: Action) {
  const text = "select sawhorse.roles($1, $2) as roles";
  const [has] = await machine.rows<{ roles: string[] }>(text, [who, agent ?? null]);
  if (!roles || roles.some((role) => has!.roles.includes(role))) return;
  const words = roles.includes("user") ? "Sign in first." : "You may not do this.";
  throw new SawhorseError("forbidden", words);
}

/** Checks a file, and with `take` keeps what is right of it. */
async function read(here: Host, options: SpreadsheetOptions, asker: Sender, request: Request) {
  const { fill = [], maxLines = 10_000 } = options;
  const { searchParams: said } = new URL(request.url);
  const name = said.get("action") ?? "";
  if (!fill.includes(name)) throw nothing();
  mustMay(asker, name);
  const thing = madeOf(here, "action", name);
  await mustDo(here, asker, thing.made as Action);
  const cells = await readSpreadsheet(new Uint8Array(await request.arrayBuffer()));
  if (cells.length > maxLines + 1)
    throw new SawhorseError(
      "invalid_input",
      `A file may have ${maxLines} lines, this one has more.`,
    );
  const { right, ...checked } = await check({
    cells,
    action: thing.made as Action,
    fields: here.shown(thing).fields ?? [],
    chosen: parsed(said.get("columns") ?? "") as Record<string, number | null> | undefined,
    language: request.headers.get("x-language") ?? "en",
    zone: zoneOf(said.get("zone")),
    namesOf: (model) =>
      here.machine.read(asker, () => namesIn(madeOf(here, "model", model).made as Model)),
  });
  const call =
    said.has("take") && right.length > 0
      ? await here.machine.start(
          madeOf(here, "action", taking(name)).made as Action,
          { lines: right },
          asker,
        )
      : undefined;
  return Response.json({
    ...checked,
    right: right.length,
    wrong: together(checked.wrong).slice(0, 100),
    call: call?.id,
  } satisfies Answer);
}
function zoneOf(said: string | null): string {
  try {
    return new Intl.DateTimeFormat("en", { timeZone: said ?? "UTC" }).resolvedOptions().timeZone;
  } catch {
    return "UTC";
  }
}
/** What a page is told of a file. */
export interface Answer extends Omit<Checked, "right" | "wrong"> {
  right: number;
  wrong: Wrong[];
  /** The call that keeps the lines, once it was asked for. */
  call: string | undefined;
}

/** How far it is: without the lines themselves, which may be many. */
async function stateOf({ machine }: Host, { who }: Sender, id: string): Promise<Response> {
  const call = /^\d{1,18}$/.test(id) ? await machine.get(id) : undefined;
  if (!call || call.who !== who || !call.name.endsWith(taking(""))) throw nothing();
  const [counted] = await machine.rows<{ n: number }>(
    "select count(*)::int as n from sawhorse.call where parent = $1 and status in ('done', 'failed')",
    [id],
  );
  const { status, output, trouble } = call;
  return Response.json({ status, trouble, done: counted?.n ?? 0, filled: output });
}

/** Any table can be downloaded, and the actions you name can be filled from a file. */
export const spreadsheets = (options: SpreadsheetOptions = {}): AddOn => ({
  name: "spreadsheets",
  maxSize: options.maxSize ?? 10_000_000,
  words: join(import.meta.dirname, "../words"),
  begin: (here) => ({
    things: (options.fill ?? []).map((name) => takes(here, name)),
    answer: async (request, whoAsks: WhoAsks) => {
      const url = new URL(request.url);
      const at = url.pathname.replace("/api/spreadsheets", "");
      const [, name, kind] = /^\/([\w-]+)\.(xlsx|csv)$/.exec(at) ?? [];
      const asker = await whoAsks(...(name ? [`list-${name}`] : (options.fill ?? [])));
      if (name) return write(here, asker, url, name, kind as "xlsx" | "csv");
      if (at === "/read" && request.method === "POST") return read(here, options, asker, request);
      const [, id] = /^\/calls\/(\d+)$/.exec(at) ?? [];
      if (id) return stateOf(here, asker, id);
      throw nothing();
    },
    ready: async () => {
      for (const name of options.fill ?? [])
        if (!here.things().some((one) => one.kind === "action" && one.name === name))
          throw new SawhorseError(
            "not_configured",
            `spreadsheets in sawhorse.config.ts: there is no action "${name}".`,
          );
    },
  }),
});
