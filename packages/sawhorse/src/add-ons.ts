import { tracingChannel } from "node:diagnostics_channel";
import { SawhorseError, type Action, type Machine, type Model } from "@sdk-e/sawhorse-core";
import { fits, type Sender } from "@sdk-e/sawhorse-core/http";
import type { AuthConfig, People } from "@sdk-e/sawhorse-people";
import { Hono, type Handler, type MiddlewareHandler } from "hono";
import { bodyLimit } from "hono/body-limit";
import { secureHeaders } from "hono/secure-headers";
import { shownOf, thingOf, withoutDoubles, type Shown, type Thing } from "./find.ts";
import { unexpected } from "./errors.ts";
import { languagesAt, sayIn } from "./html.ts";
import { urlOf, type FullConfig } from "./project.ts";
import { splitPath } from "./words.ts";

/** What an add-on gets when it begins. */
export interface Host extends Pick<People, "emailOf" | "having"> {
  machine: Machine;
  /** What the project is called, and where it stands: `https://shop.example`. */
  name: string;
  url: string;
  /** All there is in the project now, with what add-ons brought. */
  things: () => readonly Thing[];
  /** What a page may know of one: its title and fields, never its code. */
  shown: (thing: Thing) => Shown;
  /** Whether somebody fits one of these rules for a record that they see: `fits(by, order, id, order.write)`. */
  fits: (by: Sender, model: Model, id: string, rules: Model["write"]) => Promise<boolean>;
  /** The project's own pages, `/orders/:id`, and the languages each is in. Not those of add-ons. None in its tests. */
  pages: () => readonly { path: string; languages: readonly string[] }[];
  /** Only in development: call it with what would be sent, and send nothing. */
  show?: ((what: string) => void) | undefined;
}
/** What an add-on gives back. */
export interface Addition {
  /** Models, actions, tools, jobs and so on, as they would lie in the folders. */
  things?: readonly (Action | Model)[];
  /** Answers `/api/<name>` and all below it, before anything asks for a cookie or for JSON. `whoAsks()` says who it is, and refuses the key of a program. One that may do what you name gets in: `whoAsks("list-note")`. Nothing: the project answers, as if it had not been asked. */
  answer?: (
    request: Request,
    whoAsks: (...may: readonly string[]) => Promise<Sender>,
  ) => Promise<Response | undefined | void> | Response | undefined | void;
  /** Where it answers too, outside of `/api/<name>`: `["/robots.txt", "/maps/:place"]`. */
  serves?: readonly string[];
  /** Once the tables are made. */
  ready?: () => Promise<unknown>;
  /** Before the program stops: to send what is left. It has three seconds. */
  end?: () => Promise<unknown>;
}
/** A package that adds to a project. It stands in `addOns` of the configuration. */
export interface AddOn {
  name: string;
  /** Settings it can't go live without: `["MAP_KEY"]`. */
  settings?: readonly string[];
  /** The most that its addresses take at once, in bytes. Left out: 1 MB. `Infinity`: it stops by itself. */
  maxSize?: number;
  /** Where people write to the agents through it: `["slack"]`. It brings a way with the name of each. */
  channels?: readonly string[];
  /** Its module for pages: `"@you/map/react"`. What it exports as `fields` draws kinds of field. */
  react?: string;
  /** Addresses, and the module that draws each: `{ "/map/:place": "@you/map/page" }`. A page of the project at the same address comes first. */
  pages?: Readonly<Record<string, string>>;
  /** Its pages stand in the frame of the project, as the project's own do. */
  framed?: boolean;
  /** The folder with its sentences in other languages: `fr.json`, `{ "Your map": "Votre carte" }`. */
  words?: string;
  /** What it adds to signing in: plugins of Better Auth. Asked for with the first who signs in. */
  auth?: (
    here: Pick<Host, "url">,
  ) => Promise<NonNullable<NonNullable<AuthConfig["more"]>["plugins"]>>;
  /** Says who sent a request, where signing in can't: the key of a device. Nothing: signing in says it. `address` is where it came from, for a limit. */
  asks?: (
    request: Request,
    here: { machine: Machine; address: string | undefined },
  ) => Promise<(Sender & { who: string }) | undefined>;
  /** What the pages for signing in and for accounts learn of it: `{ companies: true }`. */
  ways?: Readonly<Record<string, boolean>>;
  /** Runs each time the project starts, and in development after each change. */
  begin: (here: Host) => Promise<Addition> | Addition;
}
/** The project with all that was added to it. */
export type Assembled = Awaited<ReturnType<typeof withAddOns>>;

const failed = (error: Error, asked: Request, languages: readonly string[]): Response => {
  const known = SawhorseError.is(error) ? error : unexpected(error, new URL(asked.url).pathname);
  return known.toResponse(sayIn(languages)(asked));
};

const limited = (maxSize: number) =>
  bodyLimit({
    maxSize,
    onError: () => {
      throw new SawhorseError("invalid_input", "This is too big.", { status: 413 });
    },
  });

const requests = tracingChannel("sawhorse:request");
/** Node's own way of listening in: whoever measures hears of each request. Without what was asked, for that may be somebody's. */
const told: MiddlewareHandler = async (context, next) => {
  const { method, path } = context.req;
  const about = { method, path, status: 0 };
  const answer = async () => {
    await next();
    about.status = context.res.status;
  };
  await requests.tracePromise(answer, about);
};

/** What a browser is told with every answer that doesn't say it itself. */
const SAFELY = {
  overwrite: false,
  referrerPolicy: "strict-origin-when-cross-origin",
  strictTransportSecurity: "max-age=31536000",
  // Pictures and sign-in windows of other sites need these two.
  crossOriginResourcePolicy: false,
  crossOriginOpenerPolicy: false,
} as const;

/** Nobody else shows our pages in a frame of theirs, where a press could mean something other than it seems. */
function safely({ frames = [], languages }: FullConfig): MiddlewareHandler {
  const alone = secureHeaders(SAFELY);
  const framed = secureHeaders({ ...SAFELY, xFrameOptions: false });
  return (context, next) => {
    const { path } = splitPath(context.req.path, languages);
    const isFramed = frames.some((one) => `${path}/`.startsWith(`${one}/`));
    return (isFramed ? framed : alone)(context, next);
  };
}

/** A key is made for some things only, and must not be the whole person at an address that says nothing of keys. It is told only of what the address names. */
function within<A extends Sender>(asker: A, may: readonly string[]): A {
  if (!asker.actions) return asker;
  const actions = asker.actions.filter((one) => may.includes(one));
  if (actions.length > 0) return { ...asker, actions };
  const why = may.length > 0 ? `This key is not for ${may.join(" or ")}.` : NO_KEYS;
  throw new SawhorseError("forbidden", why);
}
const NO_KEYS =
  'No key of a program is taken here. Its address names what such a key has to be for: whoAsks("list-note").';

/** Who asks is only looked up when the add-on wants to know, and a guest gets their cookie then. */
const answering =
  (answer: NonNullable<Addition["answer"]>, people: People): Handler =>
  async ({ req }, next) => {
    let cookies: readonly string[] = [];
    const said = await answer(req.raw, async (...may) => {
      const asker = await people.whoAsks(req.raw);
      cookies = asker.cookies;
      return within(asker, may);
    });
    if (!said) return next(); // who asks is looked at again there
    const whole = new Response(said.body, said);
    for (const cookie of cookies) whole.headers.append("set-cookie", cookie);
    return whole;
  };

/** The pages somebody wrote for this project. */
const ownPages = (paths: readonly string[], config: FullConfig) => {
  const others = new Set(config.addOns.flatMap(({ pages = {} }) => Object.keys(pages)));
  return paths
    .filter((path) => !["/sign-in", "/not-found"].includes(path) && !others.has(path))
    .map((path) => ({ path, languages: languagesAt(path, config) }));
};

interface Around {
  paths?: () => readonly string[];
  show?: Host["show"];
}
/** What an add-on gets to know and to work with. */
function hostOf(config: FullConfig, machine: Machine, people: People, around: Around) {
  const { emailOf, having } = people;
  const { paths = () => [], show } = around;
  return {
    machine,
    name: config.name,
    url: urlOf(config.port),
    show,
    shown: shownOf,
    emailOf,
    having,
    fits: (by, ...rest) => machine.read(by, () => fits(...rest)),
    pages: () => ownPages(paths(), config),
  } satisfies Partial<Host>;
}

/** Begins the add-ons one after the other, in the order of the configuration. */
export async function withAddOns(
  machine: Machine,
  config: FullConfig,
  own: Thing[],
  people: People,
  around: Around = {},
) {
  let things = own;
  const here: Host = { ...hostOf(config, machine, people, around), things: () => things };
  const before = new Hono();
  const ready: Addition["ready"][] = [];
  const ends: Addition["end"][] = [];
  before.use(told, safely(config));
  before.onError((error, { req }) => failed(error, req.raw, config.languages));
  for (const { name: by, begin, maxSize = 1_000_000 } of config.addOns) {
    const added = await begin(here);
    const brought = (added.things ?? []).map((made) =>
      thingOf(made, { file: `add-on ${by}`, exported: made.name }),
    );
    things = withoutDoubles([...things, ...brought]);
    ready.push(added.ready);
    ends.push(added.end);
    const { answer, serves = [] } = added;
    if (!answer) continue;
    for (const at of [`/api/${by}/*`, ...serves]) {
      if (maxSize < Infinity) before.use(at, limited(maxSize));
      before.all(at, answering(answer, people));
    }
  }
  return {
    things,
    before,
    /** Makes the tables, and then what builds on them. `careful`: what can't be taken back waits for `migrate`. */
    async apply(careful?: boolean) {
      await machine.apply(
        things.map(({ made }) => made),
        careful,
      );
      for (const one of ready) await one?.();
    },
    async end() {
      const all = Promise.allSettled(ends.map((one) => one?.()));
      await Promise.race([all, new Promise((done) => setTimeout(done, 3000).unref())]);
    },
  };
}
