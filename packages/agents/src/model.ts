import { createRequire } from "node:module";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { SawhorseError } from "@sdk-e/sawhorse-core";
import type { LanguageModel } from "ai";
import type { Budget, Price } from "./money.ts";

/** `maker/model`, a name from `models` in the configuration, a model object of the AI SDK, or `"stand-in"`: one that costs nothing and says so. */
type OneModel = LanguageModel;
/** One model, or several in a row: when the first fails, the next goes on. */
export type Model = OneModel | readonly OneModel[];
export type Asked = Exclude<LanguageModel, string>;

/** Which models a project uses. */
export interface Models {
  /** That of every agent that names none. */
  model?: Model;
  /** Names for what they are good at: `{ smart: ["anthropic/…", "mistral/…"], quick: "local/qwen" }`. */
  models?: Readonly<Record<string, Model>>;
  /** Makers at an address of your own, or any that speaks as OpenAI does: `{ local: "http://localhost:11434/v1" }`. */
  makers?: Readonly<Record<string, string>>;
  /** What models cost that the list of the framework doesn't know, or costs you something else: `{ "local/qwen": "free", "openai/…": { read: 2, written: 8 } }`. */
  prices?: Readonly<Record<string, Price>>;
  /** What all agents may spend together: `{ day: "20 USD", month: "200 USD" }`. `answer` is for each agent that says nothing. */
  budget?: Budget;
}

/** Makers whose package has another name than people use. */
const PACKAGE_OF: Readonly<Record<string, string>> = {
  bedrock: "amazon-bedrock",
  vertex: "google-vertex",
};
/** Makers whose key has another name than MAKER_API_KEY. Null: they sign in another way. */
const KEY_OF: Readonly<Record<string, string | null>> = {
  google: "GOOGLE_GENERATIVE_AI_API_KEY",
  bedrock: null,
  vertex: null,
};

type Package = Record<string, any>;
const known = new Map<string, typeof load>();
const NONE = { model: "stand-in", models: {}, makers: {}, prices: {}, budget: {} };
export let used: Required<Models> = NONE;

/** The models of this project. */
export const useModels = (models: Models): void => void (used = { ...NONE, ...models });

/** For a program in one file, where nothing can be looked for while it runs. */
export const knowMaker = (maker: string, bring: () => Promise<Package>): void =>
  void known.set(maker, bring);

/** Each model by itself: names are looked up. */
function each(model: Model = used.model, seen: readonly string[] = []): OneModel[] {
  if (Array.isArray(model)) return (model as OneModel[]).flatMap((one) => each(one, seen));
  if (typeof model !== "string" || model === "stand-in" || model.includes("/"))
    return [model as OneModel];
  const found = used.models[model];
  if (found && !seen.includes(model)) return each(found, [...seen, model]);
  const names = Object.keys(used.models).join(", ") || "none yet";
  throw new SawhorseError(
    "not_configured",
    `"${model}" is no model. Write maker/model, or a name under models in the configuration: ${names}.`,
  );
}

const makerOf = (model: OneModel): string | undefined =>
  typeof model === "string" && model.includes("/") ? model.split("/")[0] : undefined;

const packageFor = (maker: string): string =>
  `@ai-sdk/${used.makers[maker] ? "openai-compatible" : (PACKAGE_OF[maker] ?? maker)}`;

const envOf = (maker: string): string | null =>
  maker in KEY_OF ? KEY_OF[maker]! : `${maker.toUpperCase().replace(/\W/g, "_")}_API_KEY`;

/** The packages these models need, by their makers: `{ mistral: "@ai-sdk/mistral" }`. */
export const packagesOf = (model?: Model): Record<string, string> =>
  Object.fromEntries(
    each(model)
      .map(makerOf)
      .filter((maker) => maker !== undefined)
      .map((maker) => [maker, packageFor(maker)]),
  );

/** The settings that are missing before all of these models can answer. An address of one's own may do without. */
export const missingKeys = (model?: Model): string[] => [
  ...new Set(
    Object.keys(packagesOf(model))
      .filter((maker) => !used.makers[maker])
      .map(envOf)
      .filter((key) => key !== null && !process.env[key]) as string[],
  ),
];

export const nameOf = (model: OneModel): string =>
  typeof model === "string" ? model : `${model.provider}/${model.modelId}`;

/** The names of all that may be asked. */
export const every = (model?: Model): string[] => each(model).map(nameOf);

const camel = (name: string): string =>
  name.replace(/-(\w)/g, (_, letter: string) => letter.toUpperCase());

async function load(name: string): Promise<Package | undefined> {
  // From the project: a package manager may hide its packages from ours.
  const from = createRequire(join(process.cwd(), "package.json"));
  try {
    return (await import(pathToFileURL(from.resolve(name)).href)) as Package;
  } catch (error) {
    const code = (error as { code?: string }).code ?? "";
    if (/MODULE_NOT_FOUND|ERR_PACKAGE_PATH/.test(code)) return undefined;
    throw error;
  }
}

/** One that can be asked, with the name it is known by. */
export interface Ready {
  name: string;
  bring: () => Promise<Asked>;
}

/** Only loaded by who asks it: most live projects never do. */
const standIn = async (missing?: string): Promise<Asked> =>
  (await import("./develop/stand-in.ts")).standIn(missing);

/** Those that can be asked, in order. While you develop, one without its key is left out, and with no key at all a stand-in answers. */
export function readyModels(model?: Model): Ready[] {
  const live = process.env["NODE_ENV"] === "production";
  const all = each(model).filter((one) => live || missingKeys(one).length === 0);
  if (all.length === 0) return [{ name: "stand-in", bring: () => standIn(missingKeys(model)[0]) }];
  return all.map((one) => ({ name: nameOf(one), bring: () => bringModel(one) }));
}

async function bringModel(model: OneModel): Promise<Asked> {
  if (typeof model !== "string") return model;
  if (model === "stand-in") return standIn();
  const maker = makerOf(model)!;
  const [key] = missingKeys(model);
  if (key) throw new SawhorseError("not_configured", `${key} is missing. ${model} needs it.`);
  const name = packageFor(maker);
  const found = await (known.get(maker) ?? load)(name);
  if (!found)
    throw new SawhorseError(
      "not_configured",
      `The package of ${maker} is missing. Run: pnpm add ${name}`,
    );
  const id = model.slice(maker.length + 1);
  const baseURL = used.makers[maker];
  if (baseURL) {
    const apiKey = process.env[envOf(maker) ?? ""];
    const options = { name: maker, baseURL, includeUsage: true, supportsStructuredOutputs: true };
    return found["createOpenAICompatible"]({ ...options, ...(apiKey && { apiKey }) })(id);
  }
  const provider = [maker, name.slice(8), name.slice(8).split("-").at(-1) ?? ""]
    .map((one) => found[camel(one)])
    .find((one) => typeof one === "function");
  if (typeof provider !== "function")
    throw new SawhorseError("not_configured", `${name} has no maker to use. Give a model object.`);
  return provider(id);
}
