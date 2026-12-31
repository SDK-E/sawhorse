import { ReadableStream as Readable } from "node:stream/web";
import { setTimeout } from "node:timers/promises";
import type {
  LanguageModelV4,
  LanguageModelV4CallOptions,
  LanguageModelV4StreamPart,
} from "@ai-sdk/provider";

/** One thing a fake model says: text, a call of a tool, an answer in a form, or a failure. */
export type FakePart = string | { tool: string; input: unknown } | { output: unknown } | Error;
export type FakeReply = FakePart | readonly FakePart[];

/** A model for tests, with what it was asked. */
export type FakeModel = LanguageModelV4 & { readonly calls: LanguageModelV4CallOptions[] };

const TOKENS = { noCache: undefined, cacheRead: undefined, cacheWrite: undefined };
let count = 0;

const wordsOf = (text: string): string[] => text.match(/\s*\S+\s*?(?=\s|$)|\s+$/g) ?? [text];

const partsOf = (part: FakePart): (LanguageModelV4StreamPart | Error)[] => {
  if (part instanceof Error) return [part];
  if (typeof part !== "string" && "tool" in part) {
    const { tool: toolName, input } = part;
    const toolCallId = `fake-${++count}`;
    return [{ type: "tool-call", toolCallId, toolName, input: JSON.stringify(input) }];
  }
  const text = typeof part === "string" ? part : JSON.stringify(part.output);
  const id = `fake-${++count}`;
  return [
    { type: "text-start", id },
    ...wordsOf(text).map((delta) => ({ type: "text-delta" as const, id, delta })),
    { type: "text-end", id },
  ];
};

/**
 * A model that says what you wrote down, in order, and costs nothing. A function is asked each time instead.
 * `calls` shows what it was given to read.
 */
export function fakeModel(
  replies:
    | readonly FakeReply[]
    | ((prompt: LanguageModelV4CallOptions["prompt"]) => FakeReply | Promise<FakeReply>),
  { name = "fake", delay = 0 }: { name?: string; delay?: number } = {},
): FakeModel {
  const calls: LanguageModelV4CallOptions[] = [];
  const next = async (asked: LanguageModelV4CallOptions): Promise<FakePart[]> => {
    calls.push(asked);
    const reply =
      typeof replies === "function" ? await replies(asked.prompt) : replies[calls.length - 1];
    const none = new Error(`The fake model was asked ${calls.length} times and has no such reply.`);
    return [reply ?? none].flat() as FakePart[];
  };
  async function* say(
    asked: LanguageModelV4CallOptions,
  ): AsyncGenerator<LanguageModelV4StreamPart> {
    yield { type: "stream-start", warnings: [] };
    const all = await next(asked);
    for (const part of all.flatMap(partsOf)) {
      await setTimeout(delay);
      asked.abortSignal?.throwIfAborted();
      if (part instanceof Error) {
        yield { type: "error", error: part };
        return;
      }
      yield part;
    }
    const hasCalls = all.some((part) => typeof part === "object" && "tool" in part);
    yield {
      type: "finish",
      finishReason: { unified: hasCalls ? "tool-calls" : "stop", raw: undefined },
      usage: {
        inputTokens: { total: Math.ceil(JSON.stringify(asked.prompt).length / 4), ...TOKENS },
        outputTokens: { total: all.length * 5, text: undefined, reasoning: undefined },
      },
    };
  }
  return {
    specificationVersion: "v4",
    provider: "test",
    modelId: name,
    supportedUrls: {},
    calls,
    doGenerate: () => Promise.reject(new Error("The fake model only streams.")),
    doStream: async (asked) => ({
      stream: Readable.from(say(asked)) as ReadableStream<LanguageModelV4StreamPart>,
    }),
  };
}
