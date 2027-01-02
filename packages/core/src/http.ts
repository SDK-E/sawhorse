import { createHash } from "node:crypto";
import { EventEmitter, once } from "node:events";
import { Hono, type Context } from "hono";
import { bodyLimit } from "hono/body-limit";
import { streamSSE } from "hono/streaming";
import type { Action } from "./action.ts";
import { errorOf, type Call } from "./call.ts";
import { saidBy, SawhorseError, type Say } from "./error.ts";
import type { Webhook } from "./happens.ts";
import type { Asker, Machine } from "./machine.ts";
import { broke } from "./measures.ts";
import { asksGroupsOf, asksOf, pieceOf, type Model } from "./model.ts";
export { fits } from "./model.ts";
import { meant } from "./nearest.ts";
import { describeOffers, offersIn, type Offer } from "./offer.ts";
import { withRoles } from "./rights.ts";
import { asProject } from "./save.ts";

export { meant } from "./nearest.ts";
export type { Offer } from "./offer.ts";

/** Something of the project that is known by its name. */
export interface Thing {
  kind: string;
  name: string;
  description?: string | undefined;
  file: string;
  made: Action | Model;
}
/** The models among them. */
export const modelsOf = (things: readonly Thing[]): Model[] =>
  things.map(({ made }) => made).filter((made): made is Model => made.kind === "model");

/** The one of this name that can be done. The tools of a model are among them. */
export const doable = (things: readonly Thing[], name: string): Action | undefined => {
  const made = things.find((thing) => thing.name === name)?.made;
  if (made && "execute" in made) return made;
  const own = modelsOf(things).flatMap(({ tools }) => Object.values(tools));
  return own.find((one) => one.name === name);
};

/** The one of this kind and name, or an error that says what else there is. */
function named(all: readonly Thing[], kind: string, name: string, dev = false): Thing["made"] {
  const found = all.find((thing) => thing.kind === kind && thing.name === name);
  if (found) return found.made;
  const other = all.find((thing) => thing.name === name);
  const names = all.filter((thing) => thing.kind === kind).map((thing) => thing.name);
  const hint = other ? ` ${name} is a ${other.kind}: ${other.file}.` : meant(name, names);
  throw new SawhorseError("not_found", `There is no ${kind} called ${name}.${dev ? hint : ""}`);
}

/** What the server knows of the project. Asked each time, so it may change while it runs. */
export interface Project {
  name: string;
  things: Thing[];
  /** What is missing, each with its repair. */
  notes: string[];
  /** For the window: why the last change was not taken, the mails that left, and the addresses of the pages. */
  trouble?: string | undefined;
  mails?: string[];
  pages?: string[];
}
export interface ServerOptions {
  machine: Machine;
  project: () => Project;
  /** How to draw the page at this address, or nothing when there is none. */
  page: (path: string, request: Request) => (() => Promise<Drawn>) | undefined;
  /** Who sent this. It may throw `unauthenticated`. */
  whoAsks: (request: Request) => Promise<Sender>;
  /** Answers all below `/api/auth/`, and in dev `/_dev/role`. */
  auth?: (request: Request) => Promise<Response>;
  /** Answers programs that speak MCP. */
  mcp?: (request: Request, outside: Outside) => Promise<Response>;
  /** Says what went wrong in the language of whoever asks. The database and the log keep it as it was written. */
  say?: (request: Request) => Say;
  /** Shows everything to everybody. Only on one's own computer. */
  dev: boolean;
}

/** A page as a text. `missing` when it says that there is nothing here. */
export interface Drawn {
  html: string;
  missing?: boolean | undefined;
}

/** What a program outside gets to know, for the person whose key it has. */
export interface Outside {
  name: string;
  offers: Offer[];
  machine: Machine;
  by: Asker;
  /** One of their own calls. Throws `not_found`. */
  get: (id: string) => Promise<Call>;
}

/** Who sent a request. */
export interface Sender extends Asker {
  /** For the key of a program: the names of all it may use. */
  actions?: readonly string[] | undefined;
  /** When this person signed in: something grave asks for that anew. */
  since?: Date | undefined;
  /** What the browser has to keep, each a whole `set-cookie`. */
  cookies?: readonly string[] | undefined;
}

type Env = {
  Variables: {
    by: Asker;
    only: readonly string[] | undefined;
    may: (name: string) => void;
    since: Date | undefined;
  };
};
type Here = Context<Env>;
const isHome = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/;

const tooBig = (): never => {
  throw new SawhorseError("invalid_input", "This is too big.", { status: 413 });
};

/** The addresses of a project: its actions, its agents, what became of a call, and its pages. */
export function createServer(options: ServerOptions): Hono<Env> {
  const { machine, project, dev } = options;
  const app = new Hono<Env>();
  app.onError((error, { req }) =>
    (SawhorseError.is(error) ? error : unexpected(error, `${req.method} ${req.path}`)).toResponse(
      options.say?.(req.raw),
    ),
  );
  app.get("/healthz", async (c) => {
    await machine.rows("select 1");
    return c.json({ status: "ok" });
  });
  app.use("*", bodyLimit({ maxSize: 1_000_000, onError: tooBig }));
  if (dev) for (const path of ["/_dev/*", "/mcp"]) app.use(path, onlyHere);
  for (const path of ["/api/auth/*", ...(dev ? ["/_dev/role"] : [])])
    app.all(path, async (c, next) => options.auth?.(c.req.raw) ?? next());
  addWebhooks(app, machine, project);
  for (const path of ["/api/*", "/_dev/*", "/mcp"]) app.use(path, onlyJson, asker(options));
  if (dev) addWindow(app, machine, project);
  addCalls(app, options);
  addModels(app, machine, project);

  addThings(app, options);
  addOutside(app, options);
  app.get("*", async (c) => pageFor(c, options));
  return app;
}

/** Where companies call. They hear yes as soon as it is written down, so a crash loses nothing. */
function addWebhooks(app: Hono<Env>, machine: Machine, project: () => Project): void {
  app.post("/api/webhooks/:name", async (c) => {
    const name = c.req.param("name");
    const webhook = named(project().things, "webhook", name) as Webhook;
    const body = await c.req.text();
    const input = fromBody(body);
    const sure = async () => webhook.verify({ input, body, headers: c.req.raw.headers });
    if (!(await machine.read({ who: null }, () => asProject(sure))))
      throw new SawhorseError("forbidden", "This isn't signed as it should be.");
    const key = createHash("sha256").update(body).digest("hex");
    const { id } = await machine.start(webhook, input, { who: null, key });
    return c.json({ id });
  });
}
const fromBody = (body: string): unknown =>
  /^\s*[[{]/.test(body) ? parsed(body) : Object.fromEntries(new URLSearchParams(body));
/** What isn't JSON is a mistake of who sent it, not ours. */
function parsed(body: string): any {
  try {
    return JSON.parse(body);
  } catch {
    throw new SawhorseError("invalid_input", "This isn't JSON.");
  }
}
const jsonOf = async (c: Here): Promise<any> => parsed(await c.req.text());

/** What one can start by its name. */
function addThings(app: Hono<Env>, options: ServerOptions): void {
  const { machine, project, dev } = options;
  const find = (kind: string, name: string) => named(project().things, kind, name, dev) as Action;
  const start = async (c: Here, action: Action) => {
    c.var.may(action.name);
    // Whoever made a key named what it may, and that was their yes.
    if (action.fresh && !c.var.only) mustBeFresh(c.var.since);
    return machine.start(action, await jsonOf(c), { ...c.var.by, ...keyOf(c) });
  };
  const ended = async (id: string) => {
    const call = await machine.settled(id);
    if (call.status !== "failed") return call;
    throw errorOf(call);
  };
  app.post("/api/actions/:name", async (c) => {
    const action = find("action", c.req.param("name"));
    const call = await ended((await start(c, action)).id);
    if (!action.secret || call.status !== "done") return c.json(shown(call));
    if (!(await machine.rows("select from sawhorse.unkept where call = $1", [call.id])).length)
      throw new SawhorseError("secret.given", "The answer was given once, and isn't kept.", {
        status: 410,
      });
    await machine.rows("select sawhorse.unkeep($1)", [call.id]);
    return c.json(shown(call));
  });
  app.get("/api/actions/:name", async (c) => {
    const action = find("action", c.req.param("name"));
    if (action.effect !== "read")
      throw new SawhorseError(
        "invalid_input",
        `Send a POST. Only effect: "read" has a plain address.`,
      );
    c.var.may(action.name);
    const { id } = await machine.start(action, await fromQuery(action, c.req.query()), c.var.by);
    const { status, output } = await ended(id);
    if (status === "done") return c.json(output);
    throw new SawhorseError("core.failed", "It waits for a person.");
  });
  // What takes long is not waited for: the answer says where to look.
  for (const kind of ["agent", "workflow"])
    app.post(`/api/${kind}s/:name`, async (c) =>
      c.json(theirs(c, options)(await start(c, find(kind, c.req.param("name") ?? "")))),
    );
}

/** Whoever has to sign in first comes back here after it. */
async function pageFor(c: Here, options: ServerOptions): Promise<Response> {
  const { pathname, search } = new URL(c.req.url);
  const draw = options.page(pathname, c.req.raw);
  if (!draw) return c.text("There is nothing at this address.", 404);
  if (pathname !== SIGN_IN)
    try {
      know(c, await options.whoAsks(c.req.raw), []);
    } catch (error) {
      if (!SawhorseError.is(error, "unauthenticated")) throw error;
      return c.redirect(`${SIGN_IN}?back=${encodeURIComponent(pathname + search)}`);
    }
  const { html, missing } = await draw();
  // It holds what this person may see, so nobody in between keeps it.
  return c.html(html, missing ? 404 : 200, { "cache-control": "private, no-cache" });
}
const SIGN_IN = "/sign-in";

const typed = (text: string): unknown =>
  /^(-?\d+(\.\d+)?|true|false)$/.test(text) ? JSON.parse(text) : text;

/** An address holds only texts. What the schema doesn't take as a text is tried as a number, a yes or a no. */
async function fromQuery(
  action: Action,
  query: Record<string, string | undefined>,
): Promise<unknown> {
  const { issues = [] } = (await action.inputSchema?.["~standard"].validate(query)) ?? {};
  const wrong = new Set(issues.map(({ path }) => String((path as unknown[] | undefined)?.[0])));
  return Object.fromEntries(
    Object.entries(query).map(([key, text]) => [
      key,
      text !== undefined && wrong.has(key) ? typed(text) : text,
    ]),
  );
}

function unexpected(error: Error, where: string): SawhorseError {
  broke(error, where);
  console.error(error);
  return new SawhorseError("unexpected", "Something went wrong. The server's output says what.");
}

/** Another site can make a browser send a form here, but not JSON. */
const onlyJson = async (c: Here, next: () => Promise<void>): Promise<void> => {
  if (c.req.method === "POST" && !c.req.header("content-type")?.startsWith("application/json"))
    throw new SawhorseError("invalid_input", "Send JSON: content-type: application/json.");
  await next();
};

function know(c: Here, sender: Sender, things: Project["things"]): void {
  const { who, agent, since, cookies = [] } = sender;
  const model = /^record:([^:]+):/.exec(who ?? "")?.[1];
  // The key of a record may what names its model, and nothing else.
  const actions = model
    ? things.flatMap((one) => ("by" in one.made && one.made.by?.name === model ? one.name : []))
    : sender.actions;
  for (const cookie of cookies) c.header("set-cookie", cookie, { append: true });
  c.set("by", { who, agent, from: who?.startsWith("guest:") ? addressOf(c) : undefined });
  c.set("only", actions);
  c.set("since", since);
  c.set("may", (name) => {
    if (actions && !actions.includes(name))
      throw new SawhorseError("forbidden", `This key is not for ${name}.`);
  });
}

/** The last address from afar in this header is what the server in front of us saw. Such a server is near: who comes from far could write anything there. */
const addressOf = (c: Here): string | undefined => {
  const from = (c.env as Incoming | undefined)?.incoming?.socket.remoteAddress;
  return addressIn(c.req.raw, from);
};
/** For a limit that counts before it is known who asks. */
export const addressIn = ({ headers }: Request, from?: string): string | undefined => {
  if (from && !NEAR.test(from)) return houseOf(from);
  const all = headers.get("x-forwarded-for")?.split(/\s*,\s*/);
  const said = all?.findLast((one) => !NEAR.test(one)) ?? all?.at(-1) ?? from;
  return said && houseOf(said);
};
/** One connection has billions of the long addresses, so the first half counts. */
const houseOf = (address: string): string =>
  /^[^:]*$|\./.test(address)
    ? address
    : [...address.split("::")[0]!.split(":"), "0", "0", "0", "0"].slice(0, 4).join(":");
const NEAR = /^(::1$|f[cd]|(::ffff:)?(10|127|192\.168|172\.(1[6-9]|2\d|3[01]))\.)/;
type Incoming = { incoming?: { socket: { remoteAddress?: string } } };

const asker =
  (options: ServerOptions) =>
  async (c: Here, next: () => Promise<void>): Promise<void> => {
    know(c, await options.whoAsks(c.req.raw), options.project().things);
    await next();
  };

/** Sent twice with the same key, it happens once. Another person's key is another one. */
const keyOf = (c: Here): { key?: string } => {
  const key = c.req.header("idempotency-key");
  return key ? { key: `${c.var.by.who}/${c.var.by.agent ?? ""}/${key}` } : {};
};

const SHOWN = "id parent name who input output trouble status at ended agent asks".split(
  " ",
) as (keyof Call)[];
const shown = (call: Call) => Object.fromEntries(SHOWN.map((key) => [key, call[key]]));
/** A call as its person reads it. */
const theirs = (c: Here, { say }: ServerOptions) => {
  const inTheirs = say?.(c.req.raw);
  return (call: Call) => {
    if (!inTheirs || !call.trouble) return shown(call);
    const output = call.output as { details?: unknown } | null;
    const { message, ...more } = saidBy(inTheirs, call.trouble, output?.details);
    return { ...shown(call), trouble: message, output: output && { ...output, ...more } };
  };
};

const isMine = ({ who, agent }: Call, { by }: Here["var"]): boolean =>
  who === by.who && (!by.agent || agent === by.agent);

async function mineOf(machine: Machine, c: Here, id: string): Promise<Call> {
  const call = /^\d{1,18}$/.test(id) ? await machine.get(id) : undefined;
  if (call && isMine(call, c.var)) return call;
  throw new SawhorseError("not_found", `There is no call ${id}.`);
}

/** For other programs: what there is, as OpenAPI and over MCP. */
function addOutside(app: Hono<Env>, { machine, project, mcp, dev }: ServerOptions): void {
  const offers = async ({ var: { by, only } }: Here) =>
    offersIn(project().things, await withRoles(machine.rows, by), only);
  app.get("/api/openapi.json", async (c) =>
    c.json(describeOffers(project().name, await offers(c))),
  );
  app.all("/mcp", async (c, next) => {
    if (!mcp) return next();
    if (!dev && c.var.by.who?.startsWith("guest:"))
      throw new SawhorseError("unauthenticated", "Send a key: authorization: Bearer …");
    const get = (id: string) => mineOf(machine, c, id);
    return mcp(c.req.raw, {
      name: project().name,
      offers: await offers(c),
      machine,
      by: c.var.by,
      get,
    });
  });
}

/** One's own calls. Of somebody else's, one hears that there is no such call. */
function addCalls(app: Hono<Env>, options: ServerOptions): void {
  const { machine, project } = options;
  const mine = (c: Here) => mineOf(machine, c, c.req.param("id") ?? "");
  app.get("/api/calls", async (c) => {
    const { name = "", threadId, waiting } = c.req.query();
    if (waiting !== undefined)
      return c.json((await machine.waiting(c.var.by)).map(theirs(c, options)));
    const calls = await machine.list({ who: c.var.by.who ?? "", limit: 200 });
    return c.json(
      calls
        .filter(
          (call) =>
            call.name === name &&
            isMine(call, c.var) &&
            (call.input as { threadId?: string } | null)?.threadId === threadId,
        )
        .map(theirs(c, options))
        .toReversed(),
    );
  });
  app.get("/api/calls/:id", async (c) =>
    c.json((await machine.tree((await mine(c)).id)).map(theirs(c, options))),
  );
  app.get("/api/calls/:id/live", async (c) => live(c, newsOf(machine, (await mine(c)).id)));
  app.post("/api/calls/:id/stop", async (c) =>
    c.json({ stopped: await machine.stop((await mine(c)).id, c.var.by) }),
  );
  app.post("/api/calls/:id/say", async (c) => {
    const { message } = await jsonOf(c);
    if (typeof message !== "string" || !message.trim())
      throw new SawhorseError("invalid_input", 'Send { "message": "…" }.');
    return c.json({ heard: await machine.steer((await mine(c)).id, message, c.var.by) });
  });
  app.post("/api/calls/:id/answer", async (c) => {
    const { yes } = await jsonOf(c);
    const id = c.req.param("id");
    if (typeof yes !== "boolean")
      throw new SawhorseError("invalid_input", 'Send { "yes": true } or { "yes": false }.');
    const question = /^\d{1,18}$/.test(id) ? await machine.get(id) : undefined;
    const [about = ""] = question?.name.split(":") ?? [];
    if (yes && doable(project().things, about)?.fresh) mustBeFresh(c.var.since);
    if (!question || !(await machine.answer(id, yes, c.var.by)))
      throw new SawhorseError(
        "not_found",
        "Nobody waits for that answer, or it isn't yours to give.",
      );
    return c.json({ answered: yes });
  });
}

/** Ten minutes: somebody else at an open screen can't do what is grave. */
export function mustBeFresh(since?: Date): void {
  if (since && Date.now() - since.getTime() < 600_000) return;
  throw new SawhorseError("sign_in.again", "Sign in once more for this.", { status: 403 });
}

/** What pages show of the models: each person gets what the rules allow. */
function addModels(app: Hono<Env>, machine: Machine, project: () => Project): void {
  const find = (name: string) => named(project().things, "model", name) as Model;
  app.on(ASKS, "/api/models/:name", async (c) => {
    const made = find(c.req.param("name"));
    const { next, ...options } = await asked(c);
    const { models, most } = asksOf(made, options);
    const all = [made.name, ...models];
    for (const name of all) c.var.may(`list-${name}`);
    if (!(most <= MOST)) throw new SawhorseError("invalid_input", TOO_MANY);
    // So that a page knows what to listen for.
    c.header("x-models", all.join(","));
    const limit = options.limit + (next ? 1 : 0);
    return c.json(await machine.read(c.var.by, () => pieceOf(made, { ...options, limit })));
  });
  app.on(ASKS, "/api/models/:name/groups", async (c) => {
    const made = find(c.req.param("name"));
    const { limit: _, ...options } = await asked(c);
    const names = [made.name, ...asksGroupsOf(made, options).models];
    for (const name of names) c.var.may(`list-${name}`);
    c.header("x-models", names.join(","));
    return c.json(await machine.read(c.var.by, () => made.groups(options as object)));
  });
  app.get("/api/models/:name/:id/history", async (c) => {
    const made = find(c.req.param("name"));
    c.var.may(`list-${made.name}`);
    return c.json(await machine.read(c.var.by, () => made.history(c.req.param("id"))));
  });
  // One line for all the lists of a page. It only says which model changed. With `since`, when the page was drawn, it begins with those that changed meanwhile, instead of "look at all of them".
  app.get("/api/live", (c) => {
    const names = (c.req.query("of") ?? "").split(",").map((name) => find(name).name);
    for (const name of names) c.var.may(`list-${name}`);
    const since = Number(c.req.query("since")) || 0;
    const listen = (hear: (name: string) => void) => {
      const stops = names.map((name) => machine.listen(`model:${name}`, () => hear(name)));
      return () => stops.forEach((stop) => stop());
    };
    return live(c, listen, () =>
      since ? ["", ...names.filter((name) => machine.mayHaveChanged(name, since))] : [null],
    );
  });
}

/** With each of a hundred records a hundred of another is much already. */
const MOST = 50_000;
const TOO_MANY = "That may be too much at once. Say a smaller limit, also in with.";

const newsOf = (machine: Machine, id: string) => (hear: (one: unknown) => void) =>
  machine.listen(id, hear);

/** In an address, or as what is sent: a question that names a thousand records is too long for an address. */
const ASKS = ["GET", "POST"];
/** More than that comes in pieces. */
const AT_ONCE = 500;

/** How a page asks for a list. With `next` it gets one more: then it knows that there are more. */
async function asked(c: Here): Promise<{ limit: number; next?: boolean }> {
  const said =
    c.req.method === "POST"
      ? ((await jsonOf(c)) as { options?: object }).options
      : parsed(c.req.query("options") ?? "{}");
  if (!said || typeof said !== "object")
    throw new SawhorseError("invalid_input", 'options is JSON: { "where": { … }, "limit": 20 }.');
  const { limit = 100, ...options } = said as { limit?: number; with?: object };
  if (!(limit <= AT_ONCE))
    throw new SawhorseError(
      "invalid_input",
      `${AT_ONCE} at once at most. Ask for the next with skip.`,
    );
  return { ...options, ...(options.with && { with: wholeIn(options.with) }), limit };
}
/** JSON has no word for Infinity. What comes along may be wanted whole: `"limit": "all"`. */
const wholeIn = (along: object): object =>
  Object.fromEntries(
    Object.entries(along).map(([name, one]) => {
      if (!one || typeof one !== "object") return [name, one];
      const { limit, with: inner } = one;
      const all = limit === "all" && { limit: Infinity };
      return [name, { ...one, ...all, ...(inner && { with: wholeIn(inner) }) }];
    }),
  );

/** News as they come. For a call: null when it moved, else what it tells. The same twice in a row is told once. */
const live = (
  c: Here,
  listen: (hear: (news: unknown) => void) => () => void,
  // The first says: look now. Something may have moved before one listened.
  first: () => unknown[] = () => [null],
): Response =>
  streamSSE(c, async (stream) => {
    const news: unknown[] = [];
    const came = new EventEmitter();
    const stop = listen((one) => {
      if (typeof one !== "string" || !news.includes(one)) news.push(one ?? null);
      came.emit("news");
    });
    news.unshift(...first());
    stream.onAbort(() => {
      stop();
      came.emit("news");
    });
    while (!stream.aborted) {
      for (const one of news.splice(0)) await stream.writeSSE({ data: JSON.stringify(one) });
      if (news.length > 0) continue;
      await once(came, "news", { signal: AbortSignal.timeout(15_000) }).catch(() =>
        stream.write(": \n\n"),
      ); // keeps the line open
    }
  });

const onlyHere = async (c: Here, next: () => Promise<void>): Promise<Response | void> => {
  if (!isHome.test(c.req.header("host") ?? "")) return c.text("Only on this computer.", 403);
  return next();
};

/** The newest calls. Those that failed stay longer, or a busy project pushes them out of sight. */
const lately = (machine: Machine): Promise<Call[]> =>
  machine.rows(`with own as (select id, status from sawhorse.every_call where parent is null order by id desc limit 2000)
    select * from sawhorse.every_call where id in (select id from own order by id desc limit 50)
      or id in (select id from own where status = 'failed' order by id desc limit 20) order by id desc`);

/** The window. It shows everybody's calls, so it answers only on one's own computer. */
function addWindow(app: Hono<Env>, machine: Machine, project: () => Project): void {
  app.get("/_dev/all", async (c) => {
    const { things, ...about } = project();
    return c.json({
      ...about,
      things: things.map(({ made: _made, ...told }) => told),
      calls: (await lately(machine)).map(shown),
    });
  });
  app.get("/_dev/calls/:id", async (c) =>
    c.json((await machine.tree(c.req.param("id"))).map(shown)),
  );
  // All records, whoever they belong to.
  app.get("/_dev/models/:name", async (c) => {
    const made = modelsOf(project().things).find(({ name }) => name === c.req.param("name"));
    const all = async () => (made ? pieceOf(made, { names: true, limit: 100 }) : []);
    return c.json(await machine.read({ who: null }, () => asProject(all)));
  });
  app.get("/_dev/calls/:id/live", (c) => live(c, newsOf(machine, c.req.param("id"))));
  // Anything by its name, also a tool: to try it before an agent does.
  app.post("/_dev/run/:name", async (c) => {
    const { things } = project();
    const name = c.req.param("name");
    const made = doable(things, name);
    if (!made) {
      const names = things.map((thing) => thing.name);
      throw new SawhorseError("not_found", `Nothing here is called ${name}.${meant(name, names)}`);
    }
    const by = made.kind === "job" ? { who: null } : c.var.by;
    return c.json(shown(await machine.start(made, await jsonOf(c), by)));
  });
}
