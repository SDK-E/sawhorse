import type { LanguageModelV4CallOptions } from "@ai-sdk/provider";
import type { Action, Context } from "@sdk-e/sawhorse-core";
import type { AssistantModelMessage, LanguageModelUsage, ModelMessage, Tool, ToolSet } from "ai";
import { z } from "zod";
import type { Chosen } from "./choice.ts";
import { readsOfPapers, shownTo, type Papers } from "./papers.ts";
import { plainFor } from "./plain.ts";
import { costOf } from "./money.ts";
import { asking, ofMaker, type Told } from "./told.ts";
import { readyModels, type Asked, type Model, type Ready } from "./model.ts";

/** How a model is asked, as the AI SDK names it: `{ reasoning: "high", temperature: 0 }`. What only one maker knows goes in `providerOptions`. */
export type Settings = Pick<
  LanguageModelV4CallOptions,
  | "reasoning"
  | "temperature"
  | "topP"
  | "topK"
  | "seed"
  | "stopSequences"
  | "presencePenalty"
  | "frequencyPenalty"
  | "providerOptions"
>;

/** Tools a maker does itself, by the name the model sees: `{ search: [anthropic.tools.webSearch(), openai.tools.webSearch()] }`. A model gets that of its own maker, or none. */
export type MakerTools = Readonly<Record<string, readonly Tool[]>>;

/** What a model is given for one thought. */
export interface Question {
  /** The agent it is for. */
  name?: string;
  messages: ModelMessage[];
  instructions?: string | undefined;
  model?: Model | undefined;
  tools: Record<string, Action>;
  settings?: Settings | undefined;
  makerTools?: MakerTools | undefined;
  maxTokens?: number | undefined;
  /** The form of the answer. */
  output?: object | undefined;
  /** Said to nobody, and without a tool. */
  quiet?: boolean;
  /** The files that its messages speak of. */
  papers?: Papers;
}

/** Where an answer comes from. */
export interface Source {
  title?: string | undefined;
  url: string;
}

/** What came of it. */
export interface Thought {
  messages: ModelMessage[];
  calls: { toolCallId: string; toolName: string; input: unknown }[];
  text: string;
  /** Who thought it. */
  model: string;
  /** In dollars, when its price is known. */
  cost?: number | undefined;
  read: number;
  written: number;
  /** Of what it read: what the maker had kept from before, and what it keeps from now on. */
  again?: number;
  kept?: number;
  /** Those that were asked before and failed, with what they said. */
  failed?: string[];
  /** Where its maker found something for it. */
  sources?: Source[];
  /** What was said to it meanwhile, read with this thought. */
  heard?: string[];
  /** What its person had chosen just then. */
  may?: Chosen;
  /** After this one the talk begins with these, in place of all before. */
  short?: ModelMessage[];
  /** Nothing was thought: the money is used up, in words. */
  over?: string;
}

/** So long the next in the row waits for a word of this one. */
const PATIENCE = 120_000;
/** One that failed is asked last for a minute: a maker that is down would cost each thought its patience. */
const REST = 60_000;
const down = new Map<string, number>();
const isDown = ({ name }: Ready): number => Number((down.get(name) ?? 0) > Date.now());

/** One answer of a model, of the first that gives one. It can only ask for a tool: the machine does the work, so that it is kept and can wait. */
export async function think(
  question: Question,
  { signal, tell }: Context,
  thought: number,
): Promise<Thought> {
  const row = readyModels(question.model).toSorted((a, b) => isDown(a) - isDown(b));
  const failed: string[] = [];
  for (;;) {
    const [{ name, bring } = row[0]!] = row.splice(0, 1);
    tell({ thought }); // a page forgets the half sentence of the one before
    try {
      const messages = await shownTo(name, question.messages, question.papers);
      const say = (text: string) => tell({ thought, text });
      const hearing = { signal, hasNext: row.length > 0, say };
      const said = await told({ model: name, agent: question.name }, async () =>
        hear(await bring(), { ...question, messages }, hearing),
      );
      return { ...said, model: name, ...(failed.length > 0 && { failed }) };
    } catch (error) {
      if (signal.aborted) throw error;
      if (row.length === 0) throw ofMaker(error);
      down.set(name, Date.now() + REST);
      failed.push(`${name}: ${(error as Error).message}`);
    }
  }
}

/** Lets whoever measures hear of it. The answer isn't handed on: only what it took. */
async function told(one: Told, work: () => Promise<Said>): Promise<Said> {
  let said!: Said;
  await asking.tracePromise(async () => {
    said = await work();
    const { read, written, again, kept } = said;
    said.cost = await costOf(one.model, said);
    Object.assign(one, { read, written, again, kept, cost: said.cost });
  }, one);
  return said;
}

interface Hearing {
  signal: AbortSignal;
  hasNext: boolean;
  say: (text: string) => void;
}
type Said = Omit<Thought, "model" | "failed">;

async function hear(model: Asked, question: Question, hearing: Hearing): Promise<Said> {
  // Loaded for the first who asks: it weighs more than all the rest of a project that waits.
  const { isStepCount, Output, streamText } = await import("ai");
  const asked = streamText({
    ...optionsOf(question, model.provider),
    output: question.output
      ? Output.object({ schema: question.output as z.ZodType })
      : Output.text(),
    ...(hearing.hasNext && {
      maxRetries: 0,
      timeout: { firstChunkMs: PATIENCE, chunkMs: PATIENCE },
    }),
    model,
    messages: plainFor(model.provider, question.messages),
    stopWhen: isStepCount(1),
    abortSignal: hearing.signal,
    onError: () => {},
  });
  // What else the stream promises may fail as well, and nobody would be listening.
  for (const promise of [asked.text, asked.usage, asked.responseMessages, asked.toolCalls])
    Promise.resolve(promise).catch(() => {});
  // A form is no sentence: nobody reads it while it is written.
  const words = bundle(question.output || question.quiet ? () => {} : hearing.say);
  try {
    for await (const part of asked.stream) {
      if (part.type === "error") throw part.error;
      if (part.type === "abort")
        throw hearing.signal.reason ?? new Error("It said nothing for too long.");
      if (part.type === "text-delta") words.add(part.text);
    }
  } finally {
    words.flush();
  }
  const sources = (await asked.sources).flatMap((one) =>
    one.sourceType === "url" ? [{ title: one.title, url: one.url }] : [],
  );
  return {
    text: await asked.text,
    ...countOf(await asked.usage),
    messages: (await asked.responseMessages)
      .filter((one) => one.role === "assistant")
      .map((one) => ({ ...one, providerOptions: { sawhorse: noteOf(one, model.provider) } })),
    calls: (await asked.toolCalls)
      .filter((one) => !one.providerExecuted)
      .map(({ toolCallId, toolName, input }) => ({ toolCallId, toolName, input })),
    ...(sources.length > 0 && { sources }),
  };
}

/** Who said it, and whether it read on the way what strangers wrote: what its maker found for it. */
const noteOf = ({ content }: AssistantModelMessage, by: string) => ({
  by,
  ...(typeof content !== "string" &&
    content.some(({ type }) => type === "tool-result") && { untrusted: true }),
});

const countOf = ({ inputTokens = 0, outputTokens = 0, inputTokenDetails }: LanguageModelUsage) => ({
  read: inputTokens,
  written: outputTokens,
  again: inputTokenDetails.cacheReadTokens ?? 0,
  kept: inputTokenDetails.cacheWriteTokens ?? 0,
});

/** How much there is to read, guessed high: makers count between three and four letters as one. */
export function readsOf({ messages, instructions, tools, papers }: Question): number {
  const words = Object.entries(tools).map(([name, { description }]) => [name, description]);
  const letters = JSON.stringify([messages, instructions, words]).length;
  return Math.ceil(letters / 3 + words.length * 200 + (papers ? readsOfPapers(papers) : 0));
}

/** The question as the AI SDK takes it. */
function optionsOf(question: Question, maker: string) {
  const { messages, instructions, tools, settings, maxTokens, quiet } = question;
  const shown = Object.entries(tools).map(([name, { description, inputSchema, kind }]) => [
    name,
    { description, inputSchema: kind === "agent" ? TASK : (inputSchema ?? z.object({})) },
  ]);
  return {
    // Read again and again, the same words cost a tenth. Other makers do so without being asked.
    ...(messages.length > 1 || shown.length > 0 ? THRIFTY : {}),
    ...settings,
    ...(instructions && { instructions }),
    ...(maxTokens && { maxOutputTokens: maxTokens }),
    tools: { ...Object.fromEntries(shown), ...ownOf(maker, question.makerTools) } as ToolSet,
    ...(quiet && { toolChoice: "none" as const }),
  };
}

/** Those this maker does itself. Azure has those of OpenAI. */
function ownOf(maker: string, all: MakerTools = {}): ToolSet {
  const by = maker.startsWith("azure") ? "openai" : maker;
  const isOwn = (one: Tool) => by.includes(String((one as { id?: string }).id).split(".")[0]!);
  return Object.fromEntries(
    Object.entries(all).flatMap(([name, some]) => some.filter(isOwn).map((one) => [name, one])),
  );
}

const THRIFTY = { providerOptions: { anthropic: { cacheControl: { type: "ephemeral" } } } };
/** Another agent is told what to do, and which conversation that is in isn't the model's business. */
const TASK = z.object({
  message: z.string().describe("The whole task. It knows nothing of this conversation."),
  again: z.boolean().optional().describe("It remembers what you asked it before."),
  answers: z
    .boolean()
    .optional()
    .describe("Its answer goes to the person as it is, and ends yours."),
  files: z.array(z.string()).optional().describe("The ids of the files it needs."),
});

/** Puts small pieces together: a message for every word would be a lot of messages. */
function bundle(send: (text: string) => void) {
  let text = "";
  let timer: NodeJS.Timeout | undefined;
  const flush = () => {
    clearTimeout(timer);
    timer = undefined;
    if (text) send(text);
    text = "";
  };
  return {
    flush,
    add(piece: string) {
      text += piece;
      timer ??= setTimeout(flush, 40);
    },
  };
}
