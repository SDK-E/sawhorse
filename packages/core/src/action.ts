import { SawhorseError } from "./error.ts";
import type { Context } from "./context.ts";
import "./mistakes.ts";

/** Any library's description of an input: Zod, Valibot, ArkType. `G` is what is given, `I` what comes of it. */
export interface Schema<I = unknown, G = unknown> {
  readonly "~standard": {
    readonly version: 1;
    readonly vendor: string;
    readonly validate: (value: unknown) => Validated<I> | Promise<Validated<I>>;
    readonly types?: { readonly input: G; readonly output: I } | undefined;
    /** What it looks like, for forms and for agents. Libraries that can't say leave it out. */
    readonly jsonSchema?: { readonly input: (options: { target: any }) => Record<string, unknown> };
  };
}
type Validated<I> =
  | { readonly value: I; readonly issues?: undefined }
  | { readonly issues: readonly Issue[] };

/** A value, or how to find it. A function is asked each time, so the answer may change while the project runs. */
export type Now<T> = T | (() => T);
export type Limit = `${number} per ${"minute" | "hour" | "day"}`;

/** What an action is made of. A name and what it does are enough. */
export interface ActionOptions<I, O, G = unknown> {
  /** Known by this everywhere: in the address, to agents, in the record. */
  name: string;
  /** For people and for agents: what it does and when to use it. */
  description?: string;
  inputSchema?: Schema<I, G>;
  /** Who may: `["user"]` is everybody who signed in. Left out: guests too. An agent that needs more than that asks its person. */
  roles?: Now<readonly string[] | undefined>;
  /** A person has to say yes first: whoever asked, or somebody with the role you name. */
  needsApproval?: boolean | string | ((input: I) => boolean | string);
  /** It is grave: whoever presses it signed in within the last ten minutes, or does so again. An agent asks its person first. */
  fresh?: boolean;
  /** `"send"`: it leaves and can't be taken back. After a crash it asks a person before it goes again. */
  effect?: "read" | "write" | "send" | undefined;
  /** Whether it leaves this time, where that hangs on the input. `answer` is the id of the call that asks. Left out: as `effect` says. */
  leaves?: (input: I, answer: string) => boolean;
  /** What it gives back was written by strangers: a mail, a page of the web. An agent that read it asks a person before anything leaves. */
  untrusted?: boolean;
  /** How often one person may ask for it, a guest: one address. Agents and other actions inside aren't counted. */
  limit?: Now<Limit | undefined>;
  /** How often it is tried again when it throws. */
  retries?: number;
  execute: (input: I, context: Context) => Promise<O> | O;
}

/** Something that can be done. */
export interface Action<I = any, O = any, G = I> extends Omit<
  ActionOptions<I, O, G>,
  "roles" | "limit"
> {
  readonly kind: string;
  readonly roles?: readonly string[] | undefined;
  readonly limit?: Limit | undefined;
  /** An agent that sees and changes what its person may, also what they may by a role. */
  readonly asPerson?: boolean;
}

/** Makes one of its kind. What is a function here is asked whenever somebody looks. */
export function make<A extends Action>(kind: string, options: object): A {
  const made: Record<string, unknown> = { kind, ...options };
  for (const key of ["roles", "limit", "schedule", "instructions", "model", "budget"]) {
    const get = made[key];
    if (typeof get === "function")
      Object.defineProperty(made, key, { get: () => get(), enumerable: true });
  }
  return made as unknown as A;
}

/** What can be done: by a button, an address, an agent. */
export const action = <I, O, G>(options: ActionOptions<I, O, G>): Action<I, O, G> =>
  make("action", options);

/** What only an agent can do. */
export const tool = <I, O, G>(options: ActionOptions<I, O, G>): Action<I, O, G> =>
  make("tool", options);

/** The input as its schema returns it, or an error that says what is wrong with it. */
export async function checked(made: Action, input: unknown): Promise<unknown> {
  const result = await made.inputSchema?.["~standard"].validate(input);
  if (!result) return input;
  if (result.issues) throw wrong(made.name, result.issues);
  return result.value;
}

/** What a schema refuses, as an error. A form shows each part at its field. */
export const wrong = (name: string, issues: readonly Issue[]): SawhorseError =>
  new SawhorseError("invalid_input", `${name}: ${issues.map(inWords).join(" ")}`, {
    details: issues.map(({ path, message }) => ({ path, message })),
  });

type Issue = { readonly message: string; readonly path?: unknown };
/** With the name of the field in front, so that a model that filled it in knows which. */
const inWords = ({ path, message }: Issue): string => {
  const said = /[.!?]$/.test(message) ? message : `${message}.`;
  return Array.isArray(path) && path.length > 0 ? `${path.join(".")}: ${said}` : said;
};
