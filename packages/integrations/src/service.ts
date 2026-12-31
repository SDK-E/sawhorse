import type { Action, Context } from "sawhorse";
import { ask } from "./ask.ts";
import { heard, type HeardOptions } from "./heard.ts";
import { home } from "./home.ts";
import { toolOf, type ToolOptions } from "./tool.ts";

/** Linked with a key that the person copies from there. */
export interface ByKey {
  /** What it is called there: "API key". */
  key: string;
  /** Where to find it, in a sentence. */
  help?: string;
  /** How it is sent. Left out: `authorization: Bearer …`. */
  send?: (key: string) => Record<string, string>;
}
/** Linked by signing in there and saying yes: OAuth 2 with PKCE. */
export interface BySignIn {
  authorize: string;
  token: string;
  /** Where a link is taken back when somebody unlinks. */
  revoke?: string;
  scopes?: readonly string[];
  /** Of the project, as the service gave them. Asked each time: `() => ({ id: process.env.CAL_ID!, secret: process.env.CAL_SECRET! })`. */
  client: () => { id: string; secret: string };
  /** Some want id and secret as a header instead of in the form. */
  basic?: boolean;
  /** More words for `authorize`: `{ access_type: "offline" }`. */
  more?: Readonly<Record<string, string>>;
}
/** An outside service, as its documentation describes it. */
export interface ServiceOptions {
  /** Its name in addresses: `calendar`. */
  name: string;
  /** For people. Left out: the name. */
  title?: string;
  /** All it is asked begins with this. Keys go nowhere else. */
  address: string;
  link: ByKey | BySignIn;
  /** Whose account is linked. Left out: of each person. `organization`: one for all its members, by an owner or admin of it. `project`: one for all, by an admin. */
  whose?: "person" | "organization" | "project";
  /** Asked when it is linked, and to find out whether a link still stands. */
  account?: { get: string; id?: (me: any) => string; name: (me: any) => string };
  /** The header by which it does the same thing only once: `"idempotency-key"`. With it, writing is tried again too. */
  once?: string;
}

/** `"GET /events/:id"` */
export type Question = `${"GET" | "POST" | "PUT" | "PATCH" | "DELETE"} /${string}`;
/** An account that is linked. */
export interface Client {
  /** Whose: `"ana"`, `"@acme"`, or `"project"`. */
  readonly owner: string;
  /**
   * `ask("GET /events/:id", { id, day })`: what isn't in the path goes along behind it, or as JSON when it writes. A form or a file goes as it is.
   * JSON comes back as it is, text as text, all else as bytes.
   */
  ask<T = any>(question: Question, input?: object): Promise<T>;
}
/** A service the project knows. */
export interface Service extends ServiceOptions {
  readonly title: string;
  readonly whose: "person" | "organization" | "project";
  /** What happens when it calls. */
  readonly hears: Action[];
  /** The account of whoever this call is for, or of somebody else who linked one. */
  for(context: Context, owner?: string): Client;
  /** All who linked one, for a job that goes through them. */
  owners(): Promise<string[]>;
  /** One question as a tool for agents. What it answers counts as written by strangers. */
  tool(options: ToolOptions): Action;
  /** What happens when the service calls: signed, each once, for whoever linked that account. */
  heard<M>(options: HeardOptions<M>): void;
}

/** Whose account counts for somebody. Of a guest there is none. */
export function ownerOf({ whose }: Service, who: string | null): string {
  if (whose === "project") return whose;
  if (!who || who.startsWith("guest:")) return "";
  const organization = who.split("@")[1];
  return whose === "person" ? who : organization ? `@${organization}` : "";
}

// The same words again after a crash get the same number, so what was done is known.
const asked = new WeakMap<Context, number>();
const clientOf = (of: Service, context: Context, owner: string): Client => ({
  owner,
  async ask(question, input = {}): Promise<any> {
    if (question.startsWith("GET ")) {
      // An answer from outside can take long, and must not hold a connection to the database.
      await context.calls([]);
      return ask(of, owner, { question, input, signal: context.signal });
    }
    const n = (asked.get(context) ?? 0) + 1;
    asked.set(context, n);
    return context.step(`${of.name} ${n}: ${question}`, (key) =>
      ask(of, owner, { question, input, key, signal: context.signal }),
    );
  },
});

/** Describes a service. Goes in `src/services.ts`, and all of that file into `integrations(…)`. */
export function service(options: ServiceOptions): Service {
  const made: Service = {
    title: options.name,
    whose: "person",
    ...options,
    hears: [],
    for: (context, owner = ownerOf(made, context.who)) => clientOf(made, context, owner),
    async owners() {
      const text = "select owner from linked_account where service = $1 and trouble is null";
      const rows = await home().machine.rows<{ owner: string }>(text, [made.name]);
      return rows.map(({ owner }) => owner);
    },
    tool: (tool) => toolOf(made, tool),
    heard: (what) => void made.hears.push(...heard(made, what)),
  };
  return made;
}
