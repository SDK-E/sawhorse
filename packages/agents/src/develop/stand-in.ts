import { wordsOf as titleOf } from "@sdk-e/sawhorse-core/part";
import type {
  LanguageModelV4,
  LanguageModelV4CallOptions,
  LanguageModelV4FunctionTool,
} from "@ai-sdk/provider";
import { fakeModel, type FakeReply } from "./fake-model.ts";
import { sampleOf } from "./sample.ts";

type Prompt = LanguageModelV4CallOptions["prompt"];
type Schema = Record<string, any>;

const wordsOf = (text: string): string[] => text.toLowerCase().match(/[\p{L}\d]{3,}/gu) ?? [];

/** The tool whose name and description share most words with what was said. */
function toolFor(said: string, tools: readonly LanguageModelV4FunctionTool[]) {
  const words = new Set(wordsOf(said));
  const score = ({ name, description = "" }: LanguageModelV4FunctionTool) => {
    const named = wordsOf(name.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/[_-]/g, " "));
    return (
      named.filter((word) => words.has(word)).length * 3 +
      new Set(wordsOf(description)).intersection(words).size
    );
  };
  const [best] = tools
    .map((tool) => ({ tool, points: score(tool) }))
    .toSorted((a, b) => b.points - a.points);
  return best && best.points > 0 ? best.tool : undefined;
}

/** "Broad beans" and "broad-bean" are the same to somebody who talks. */
const plain = (text: string): string => text.toLowerCase().replace(/[^\p{L}\d]+/gu, " ");
/** Words at the end that name nothing. */
const EMPTY = /(\s+(for|to|me|us|it|please|now|thanks|thank you))+\W*$/i;

/** An input made from the words that were said: numbers in order, a choice that was named, the last name or word. */
function inputFrom(said: string, schema: Schema): unknown {
  const numbers = (said.match(/-?\d+([.,]\d+)?/g) ?? []).map((one) =>
    Number(one.replace(",", ".")),
  );
  const names = said.match(/(?<=\s)\p{Lu}[\p{L}-]+/gu) ?? [];
  const quoted = said.match(/(?<=")[^"]+(?=")/g) ?? [];
  const last = said.replace(EMPTY, "").match(/[\p{L}\d-]+(?=\P{L}*$)/u)?.[0] ?? said;
  const texts = [...quoted, ...names, last];
  const fill = (part: Schema): unknown => {
    if (part["enum"])
      return (
        part["enum"].find((one: unknown) => plain(said).includes(plain(String(one)))) ??
        part["enum"][0]
      );
    if (part["type"] === "number" || part["type"] === "integer")
      return numbers.shift() ?? sampleOf(part, "");
    if (part["type"] === "string" && !part["format"])
      return (texts.length > 1 ? texts.shift() : texts[0]) ?? said;
    return sampleOf(part, said);
  };
  const { properties = {}, required = [] } = schema;
  // What may be left out is, except a number when one was said.
  const isSaid = ([name, part]: [string, Schema]) =>
    required.includes(name) || (numbers.length > 0 && /number|integer/.test(part["type"]));
  return Object.fromEntries(
    Object.entries(properties as Schema)
      .filter(isSaid)
      .map(([name, part]) => [name, fill(part)]),
  );
}

const textOf = (prompt: Prompt): string => {
  const last = prompt.findLast(({ role }) => role === "user");
  return last?.role === "user"
    ? last.content.map((part) => (part.type === "text" ? part.text : "")).join(" ")
    : "";
};

/** What a tool gave, as a person would say it. */
function spoken(value: unknown): string {
  if (Array.isArray(value))
    return value.length > 0 ? value.map(spoken).join("; ") : "nothing found";
  if (typeof value !== "object" || value === null) return String(value ?? "done");
  return Object.entries(value)
    .filter(([key]) => !["id", "owner", "created"].includes(key))
    .map(([key, one]) => `${titleOf(key).toLowerCase()} ${spoken(one)}`)
    .join(", ");
}

function reply(
  prompt: Prompt,
  tools: readonly LanguageModelV4FunctionTool[],
  missing: string | undefined,
): FakeReply {
  const last = prompt.at(-1);
  if (last?.role === "tool") {
    const told = last.content.map((part) => {
      if (part.type !== "tool-result") return "";
      const { output } = part;
      if (output.type === "error-text" || output.type === "text")
        return `${part.toolName}: ${output.value}`;
      return `${titleOf(part.toolName)}: ${spoken("value" in output ? output.value : null)}`;
    });
    return told.join(". ").replace(/\.?$/, ".");
  }
  const said = textOf(prompt);
  const tool = toolFor(said, tools);
  if (tool) return { tool: tool.name, input: inputFrom(said, tool.inputSchema) };
  const why = missing
    ? `Put ${missing} in .env and a real one answers.`
    : "A real one answers once you name it.";
  const can =
    tools.length > 0 ? ` I can already use: ${tools.map(({ name }) => name).join(", ")}.` : "";
  return `You said "${said}". I am a stand-in for a model, so that you can begin without a key.${can} ${why}`;
}

/** A model that costs nothing: it picks a tool by the words you use, and says that it is a stand-in. */
export function standIn(missing?: string): LanguageModelV4 {
  let tools: readonly LanguageModelV4FunctionTool[] = [];
  let form: Schema | undefined;
  const answer = (prompt: Prompt): FakeReply => {
    const said = reply(prompt, tools, missing);
    if (!form || (typeof said === "object" && "tool" in said)) return said;
    return { output: inputFrom(textOf(prompt), form) };
  };
  const model = fakeModel(answer, { name: "stand-in", delay: 15 });
  return {
    ...model,
    provider: "sawhorse",
    doStream: (asked) => {
      tools = (asked.tools ?? []).filter((tool) => tool.type === "function");
      form = asked.responseFormat?.type === "json" ? asked.responseFormat.schema : undefined;
      return model.doStream(asked);
    },
  };
}
