import { SawhorseError, sql, type Action, type Context } from "@sdk-e/sawhorse-core";
import { Pause } from "@sdk-e/sawhorse-core/part";
import type { ModelMessage } from "ai";
import { act } from "./act.ts";
import type { AgentInput, AgentOptions, AgentOutput, Change } from "./agent.ts";
import { chosen, hasRecords, stricter, type Chosen } from "./choice.ts";
import { judge, type Judged } from "./judge.ts";
import { isMarked, marked, WARNING } from "./mark.ts";
import { MEMORY, remembered } from "./memory.ts";
import { costOf, Purse, type Budget } from "./money.ts";
import { bring, withFiles, type Papers } from "./papers.ts";
import type { Loaded } from "./outside.ts";
import { clipped, roomOf, SHORTEN, shortOf, sinceShort, split } from "./short.ts";
import { readsOf, think, type Question, type Source, type Thought } from "./think.ts";

/** An agent as it is made: what is a function in its options is asked at each look. */
export interface Made extends Omit<Question, "messages" | "output"> {
  name: string;
  steps: number;
  budget?: Budget;
  memory?: boolean;
  output?: Action["inputSchema"];
  check?: AgentOptions<any>["check"];
  before?: AgentOptions["before"];
}

/** So often an answer may be wrong before the agent gives up. */
const TRIES = 3;
const NOTHING: Thought = { messages: [], calls: [], text: "", model: "", read: 0, written: 0 };
const fromUser = (content: string): ModelMessage => ({ role: "user", content });

/** One answer of an agent, from the message to the last word. After a pause or a crash it begins again from the top, and what was thought and done is read, not repeated. */
export class Run {
  readonly #made: Made;
  readonly #input: AgentInput;
  readonly #context: Context;
  readonly #messages: ModelMessage[];
  readonly #purse: Purse;
  readonly #papers: Papers = new Map();
  /** How often a person allowed as much again. */
  #times = 0;
  #before: ModelMessage[] = [];
  #may: Chosen = {};
  /** What it remembers of this person. Undefined where it has no memory. */
  #facts: string | undefined;
  /** How much of what was said meanwhile it has read. */
  #known = 0;
  #wrong = 0;
  readonly #sources: Source[] = [];
  #read = 0;
  #written = 0;

  constructor(made: Made, input: AgentInput, context: Context) {
    this.#made = made;
    this.#input = input;
    this.#context = context;
    this.#purse = new Purse({
      agent: made.name,
      own: () => made.budget,
      given: input.budget,
      context,
    });
    const { message, files, untrusted = !!files?.length } = input;
    this.#messages = [marked({ role: "user", content: withFiles(message, files) }, untrusted)];
  }

  async go(): Promise<AgentOutput<any>> {
    const { name, steps, memory } = this.#made;
    const { threadId, fresh } = this.#input;
    const { who } = this.#context;
    await this.#context.read(async () => {
      this.#before = threadId && !fresh ? await said(name, threadId) : [];
      this.#may = await chosen(name, who);
      if (memory && who && hasRecords()) this.#facts = await remembered(name, who);
    });
    for (let n = 1; n <= steps; n++) {
      await this.#shorten(n);
      const thought = await this.#think(n);
      if (thought.calls.length > 0 && !(await this.#act(thought, n))) continue;
      const judged = await this.#judge(thought, n);
      if (!judged) continue;
      // Before the last look, which holds the database until the end.
      const cost = await this.#purse.spent();
      if (!(await this.#hasMore())) return this.#answer(thought, judged, cost);
    }
    throw new SawhorseError("limit_reached", `${name} had ${steps} thoughts and is not done.`);
  }

  /** Does what the thought asks for. True: a helper's answer is the answer. */
  async #act(thought: Thought, n: number): Promise<boolean> {
    const { done, passed } = await act(thought, {
      threadId: this.#input.threadId,
      tools: this.#tools,
      context: this.#context,
      thought: n,
      isStrange: this.#isStrange,
      share: this.#purse.share,
    });
    this.#messages.push(await clipped(done, await roomOf(this.#made.model)));
    if (passed === undefined) return false;
    this.#messages.push({ role: "assistant", content: passed });
    thought.text = passed;
    return true;
  }

  /** Strangers wrote some of what it read. */
  get #isStrange(): boolean {
    return isMarked(this.#before) || isMarked(this.#messages);
  }

  async #think(n: number): Promise<Thought> {
    await Promise.all(
      Object.values(this.#tools).map((one) => (one as Partial<Loaded>).load?.(this.#context)),
    );
    const heard = (await this.#context.read(() => hear(false))).slice(this.#known);
    const thought = await this.#within(`thought ${n}`, async () => {
      const messages = [...this.#before, ...this.#messages];
      const spent = await this.#purse.spent();
      const moment = { who: this.#context.who, thought: n, spent, messages };
      // What it reads lets go of the database again, or that would wait as long as the model thinks.
      const changed = await this.#context.read(async () => this.#made.before?.(moment));
      const { tools, may: rules = {}, ...change } = changed ?? {};
      const hidden = Object.keys(this.#tools).filter((tool) => tools && !tools.includes(tool));
      const may = {
        ...stricter(this.#may, rules),
        ...Object.fromEntries(hidden.map((tool) => [tool, "deny" as const])),
      };
      const question = this.#question(heard.map(fromUser), may, change);
      return { ...(await this.#paid(question, n)), heard, may };
    });
    const { heard: news = [], messages, read, written, sources = [] } = thought;
    this.#sources.push(...sources);
    this.#known += news.length;
    this.#messages.push(...news.map(fromUser), ...messages);
    this.#read += read;
    this.#written += written;
    return thought;
  }

  get #tools(): Made["tools"] {
    return { ...this.#made.tools, ...(this.#facts !== undefined && MEMORY) };
  }

  #question(
    news: ModelMessage[],
    may = this.#may,
    change: Omit<Change, "tools" | "may"> = {},
  ): Question {
    const tools = Object.entries(this.#tools).filter(([tool]) => may[tool] !== "deny");
    return {
      ...this.#made,
      ...change,
      makerTools: Object.fromEntries(
        Object.entries(this.#made.makerTools ?? {}).filter(
          ([one]) => (may[one] ?? "allow") === "allow",
        ),
      ),
      instructions: this.#instructions(change.instructions),
      tools: Object.fromEntries(tools),
      papers: this.#papers,
      messages: [...this.#before, ...this.#messages, ...news],
    };
  }

  /** When the talk gets too long, it goes on from what the model itself writes down of it. */
  async #shorten(n: number): Promise<void> {
    const question = this.#question([]);
    const room = await roomOf(question.model);
    if (readsOf(question) < room) return;
    const { short, read, written } = await this.#within(`in short ${n}`, async () => {
      const { older, recent } = await split(question.messages, room);
      if (older.length === 0) return NOTHING;
      const messages = [...older, fromUser(SHORTEN)];
      const asked = { ...question, messages, output: undefined, quiet: true };
      const thought = await this.#paid(asked, n);
      if (!thought.text) return thought; // it goes on with all of it
      return { ...thought, short: [marked(shortOf(thought.text), isMarked(older)), ...recent] };
    });
    this.#read += read;
    this.#written += written;
    if (!short) return;
    this.#before = [];
    this.#messages.splice(0, Infinity, ...short);
  }

  /** Thinks what the money allows. When it is used up, whoever may is asked for as much again. */
  async #within(name: string, work: () => Promise<Thought>): Promise<Thought> {
    for (;;) {
      const times = this.#times;
      const thought = await this.#context.step(times > 0 ? `${name}, paid ${times}` : name, work);
      if (thought.over === undefined) return thought;
      const { ask } = this.#purse;
      const role = ask === true ? undefined : ask;
      const show = { why: thought.over };
      if (!ask || !(await this.#context.approval(`budget ${times + 1}`, show, role)))
        throw new SawhorseError("agents.over_budget", thought.over, { status: 402 });
      this.#times += 1;
    }
  }

  async #paid(question: Question, n: number): Promise<Thought> {
    await bring(this.#papers, question.messages, this.#context);
    const reads = readsOf(question);
    const allowed = await this.#purse.allow(question, reads, this.#times);
    if (typeof allowed === "string") return { ...NOTHING, over: allowed };
    const { maxTokens, settle } = allowed;
    try {
      const thought = await think({ ...question, maxTokens }, this.#context, n);
      await settle(await costOf(thought.model, thought));
      return thought;
    } catch (error) {
      // One that was stopped has cost something, and nobody says how much: all that was put aside counts.
      if (!this.#context.signal.aborted) await settle(0);
      throw error;
    }
  }

  /** With the sentence about strangers where some may be read. The same in each thought: a maker remembers what doesn't change. */
  #instructions(instructions = this.#made.instructions): string | undefined {
    const { tools, makerTools } = this.#made;
    const some =
      makerTools || Object.values(tools).some((one) => one.untrusted || one.kind === "agent");
    const warning = (some || isMarked(this.#messages.slice(0, 1))) && WARNING;
    return [instructions, warning, this.#facts].filter(Boolean).join("\n\n") || undefined;
  }

  /** The answer when it is good. What is wrong with it goes back to the model. */
  async #judge({ text }: Thought, n: number): Promise<Judged | undefined> {
    const { name, output, check } = this.#made;
    if (!output && !check) return {};
    const judged = await this.#context.step(`check ${n}`, () => judge(this.#made, text));
    if (!judged.trouble) return judged;
    if (++this.#wrong === TRIES)
      throw new SawhorseError(
        "agents.wrong_answer",
        `${name} gave no good answer: ${judged.trouble}`,
      );
    this.#messages.push(fromUser(`${judged.trouble}\nAnswer again, the whole of it.`));
    return undefined;
  }

  /** Whether something was said meanwhile that it has to read first. */
  async #hasMore(): Promise<boolean> {
    if ((await this.#context.read(() => hear(false))).length > this.#known) return true;
    // From here on nobody can say more. What came in between is read from the top.
    if ((await hear(true)).length > this.#known) throw new Pause(new Date());
    return false;
  }

  #answer({ text, model }: Thought, { output }: Judged, cost: number): AgentOutput<any> {
    return {
      text,
      output,
      messages: this.#messages,
      model,
      read: this.#read,
      written: this.#written,
      cost,
      ...(this.#sources.length > 0 && { sources: this.#sources }),
      untrusted: this.#isStrange,
    };
  }
}

/** What was said to it while it works. "last": nothing more can be. */
const hear = async (last: boolean): Promise<string[]> =>
  (await sql<{ said: string }>("select sawhorse.heard($1) as said", [last])).map(
    ({ said: one }) => one,
  );

/** What was said in this conversation before, by the one who asks. */
async function said(name: string, threadId: string): Promise<ModelMessage[]> {
  const rows = await sql<{ messages: ModelMessage[] }>(
    `select output->'messages' as messages from sawhorse.mine
     where name = $1 and input->>'threadId' = $2 and status = 'done' order by id desc limit 200`,
    [name, threadId],
  );
  return sinceShort(rows.toReversed().flatMap(({ messages }) => messages));
}
