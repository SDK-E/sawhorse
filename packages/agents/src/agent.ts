import type { Action, Context } from "@sdk-e/sawhorse-core";
import { make, type Now } from "@sdk-e/sawhorse-core/part";
import type { ModelMessage } from "ai";
import { z } from "zod";
import type { Chosen } from "./choice.ts";
import type { Model } from "./model.ts";
import type { Budget, Dollars } from "./money.ts";
import { Run, type Made } from "./run.ts";
import type { MakerTools, Settings, Source } from "./think.ts";

/** What an agent is made of. Only its name is needed. */
export interface AgentOptions<O = undefined> {
  /** Known by this everywhere: in the address, in the terminal, in the record. */
  name: string;
  /** For people, and for other agents that may use it. */
  description?: string;
  /** What a person could say first, to press. */
  suggestions?: readonly string[];
  /** Who it is and how it works. A function is asked before each thought. */
  instructions?: Now<string | undefined>;
  /** Left out: the one in the configuration. Several in a row: when the first fails, the next goes on. */
  model?: Now<Model | undefined>;
  /** How the model is asked: `{ reasoning: "high" }`. */
  settings?: Settings;
  /** What a maker does itself, such as searching the web: `{ search: [anthropic.tools.webSearch_20260209(), openai.tools.webSearch()] }`. A model gets the one of its maker, or none. What is found counts as strangers' text. */
  makerTools?: MakerTools;
  /** The form of its answer, in `output`. What doesn't fit goes back to the model. */
  output?: Form<O>;
  /** Looks at an answer before anybody gets it. A sentence that says what is wrong with it goes back to the model. */
  check?: (
    answer: O extends undefined ? string : O,
  ) => Awaitable<string | false | undefined | void>;
  /** What it can do. The name in front is the one the model sees. */
  tools?: Record<string, Action>;
  /** Who may talk to it: `["user"]` is everybody who signed in. Left out: guests too. */
  roles?: Now<readonly string[] | undefined>;
  /** It sees and changes what whoever asks may, also what they may by a role. Left out: only what everybody may. An action that only a role may start still asks them first. */
  asPerson?: boolean;
  /** How often one person may write to it, a guest: one address. `"30 per hour"`. */
  limit?: Now<Action["limit"]>;
  /** Where people write to it as well: `["slack", "telegram"]`. */
  channels?: readonly string[];
  /** Remembers what a person told it, from one conversation to the next. Each person sees and removes what it knows of them. */
  memory?: boolean;
  /** What is different for the next thought: `({ spent }) => (spent > 0.2 ? { model: "mistral/small" } : {})`. */
  before?: (now: Moment) => Awaitable<Change | undefined | void>;
  /** What it may cost: `{ answer: "0.50 USD", day: "2 USD" }`. */
  budget?: Now<Budget | undefined>;
  /** How many thoughts it may have in one answer. */
  steps?: number;
  /** How long one thought may be, in tokens. Left out: as long as the model can, which may cost a lot. */
  maxTokens?: number;
}

/** Where an agent stands before a thought. */
export interface Moment {
  /** Who asks. */
  who: string | null;
  /** 1 is the first. */
  thought: number;
  /** In dollars, on this answer until now. */
  spent: number;
  messages: readonly ModelMessage[];
}
/** What counts for one thought, in place of what the agent has. */
export interface Change {
  model?: Model;
  instructions?: string;
  settings?: Settings;
  /** Only these of its tools, by the names the model sees. */
  tools?: readonly string[];
  /** `{ sendLetter: "ask" }`: for this person, as your own rules say. It only takes away: the stricter of this and what they chose counts. */
  may?: Chosen;
}

/** What an agent is given. */
export interface AgentInput {
  message: string;
  /** Messages with the same one are a conversation: it reads what was said before. */
  threadId?: string | undefined;
  /** It reads nothing of what was said there before. */
  fresh?: boolean | undefined;
  /** The ids of files it should look at: pictures, PDF, texts. Whoever asks has to be one who may have them. */
  files?: readonly string[] | undefined;
  /** The message holds what strangers wrote, such as a mail: before anything leaves, a person is asked. With files it is so by itself. */
  untrusted?: boolean | undefined;
  /** What this answer may cost at most, with what other agents do for it. The agent's own limit stays. */
  budget?: Dollars | undefined;
}

/** What an agent gives back. */
export interface AgentOutput<O = unknown> {
  text: string;
  /** The answer in its form, when the agent has one. */
  output: O;
  /** All that was said and done, from the message on, as the AI SDK writes it. */
  messages: ModelMessage[];
  /** Who thought the last thought. */
  model: string;
  /** Tokens. */
  read: number;
  written: number;
  /** In dollars, with what other agents did for it. A model whose price isn't known counts for nothing. */
  cost: number;
  /** Pages its maker found for it. */
  sources?: readonly Source[];
  /** Strangers wrote some of what it read. */
  untrusted?: boolean;
}

/** Someone who thinks and uses tools. It is an action, so it can be used wherever an action can. */
export interface Agent<O = any> extends Action<AgentInput, AgentOutput<O>> {
  readonly kind: "agent";
  readonly instructions?: string | undefined;
  readonly tools: Record<string, Action>;
  readonly model?: Model;
  readonly channels?: readonly string[];
}

type Awaitable<T> = T | Promise<T>;
type Form<O> = NonNullable<Action<O>["inputSchema"]>;

const inputSchema = z.object({
  message: z.string().min(1),
  files: z.array(z.string()).max(10).optional(),
  threadId: z.string().optional(),
  fresh: z.boolean().optional(),
  untrusted: z.boolean().optional(),
  budget: z.templateLiteral([z.number(), " USD"]).optional(),
});

/** Makes someone who thinks and uses tools. Put it in src/agents and it can be talked to. */
export function agent<O = undefined>(options: AgentOptions<O>): Agent<O> {
  const made: Agent<O> = make("agent", {
    inputSchema,
    tools: {},
    steps: 20,
    ...options,
    execute: (input: AgentInput, context: Context) =>
      new Run(made as unknown as Made, input, context).go(),
  });
  return made;
}
