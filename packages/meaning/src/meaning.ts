import { readFile } from "node:fs/promises";
import { availableParallelism, homedir } from "node:os";
import { join } from "node:path";
import type { EmbeddingModelV4 } from "@ai-sdk/provider";
import { Tokenizer } from "@huggingface/tokenizers";
import { InferenceSession, Tensor } from "onnxruntime-node";
import { BEKKO, bring, type Source } from "./files.ts";

/** Nothing is needed. */
export interface MeaningOptions {
  /** Where the model is kept, 160 MB. Left out: `.cache/sawhorse` in the home folder, for all projects on this machine. */
  folder?: string;
  /** How many processors it may use at once. Left out: half of them. */
  threads?: number;
}

/** Enough for a page of text. What comes after it doesn't count. */
const LONGEST = 512;

/**
 * A small free model that says what texts mean, in more than a hundred languages. It runs in the project itself: no key,
 * no costs, and no text leaves the server. It is an embedding model as the AI SDK knows them.
 */
export const meaning = (options: MeaningOptions = {}): EmbeddingModelV4 & { enough: number } =>
  modelOf(BEKKO, options);

export function modelOf(
  source: Source,
  {
    folder = join(homedir(), ".cache/sawhorse"),
    threads = Math.ceil(availableParallelism() / 2),
  }: MeaningOptions = {},
): EmbeddingModelV4 & { enough: number } {
  let loading: ReturnType<typeof load> | undefined;
  return {
    specificationVersion: "v4",
    provider: "sawhorse",
    modelId: source.name,
    maxEmbeddingsPerCall: 16,
    supportsParallelCalls: false,
    enough: 0.27,
    async doEmbed({ values }) {
      // One that couldn't be fetched is tried again the next time.
      loading ??= load(source, folder, threads).catch((error: unknown) => {
        loading = undefined;
        throw error;
      });
      const read = await loading;
      return { embeddings: await read(values), warnings: [] };
    },
  };
}

async function load(source: Source, top: string, threads: number) {
  const folder = await bring(source, top);
  const json = async (file: string) =>
    JSON.parse(await readFile(join(folder, file), "utf8")) as object;
  const tokenizer = new Tokenizer(
    await json("tokenizer.json"),
    await json("tokenizer_config.json"),
  );
  const session = await InferenceSession.create(join(folder, "model.onnx"), {
    intraOpNumThreads: threads,
    enableCpuMemArena: false,
  });
  return async (texts: readonly string[]): Promise<number[][]> => {
    const all = texts.map((text) => tokenizer.encode(text).ids.slice(0, LONGEST));
    const wide = Math.max(1, ...all.map((ids) => ids.length));
    const ids = new BigInt64Array(all.length * wide);
    const there = new BigInt64Array(all.length * wide);
    for (const [row, one] of all.entries())
      for (const [at, id] of one.entries()) {
        ids[row * wide + at] = BigInt(id);
        there[row * wide + at] = 1n;
      }
    const shape = [all.length, wide];
    const found = await session.run({
      input_ids: new Tensor("int64", ids, shape),
      attention_mask: new Tensor("int64", there, shape),
    });
    const { data, dims } = found[session.outputNames[0]!]!;
    return all.map((one, row) =>
      middle(data as Float32Array, row * wide, one.length, dims.at(-1)!),
    );
  };
}

/** The mean of what each word became. */
function middle(data: Float32Array, from: number, words: number, size: number): number[] {
  const sum = Array.from({ length: size }, () => 0);
  for (let word = 0; word < words; word++)
    for (let n = 0; n < size; n++) sum[n]! += data[(from + word) * size + n]! / words;
  return sum;
}
