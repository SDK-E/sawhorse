// Its own door: the client weighs more than all the rest, and most projects ask nobody.
import { SawhorseError, tool, type Action, type Context } from "@sdk-e/sawhorse-core";
import { z } from "zod";

/** A service that offers its tools as MCP. */
export interface Service {
  url: string;
  /** What goes along with each question, such as a key: `({ who }) => ({ authorization: … })`. */
  headers?: (context: Context) => Promise<Record<string, string>> | Record<string, string>;
  /** Which of its tools are used, by their names there, and what each does: `{ search_issues: "read", create_issue: "send" }`. What isn't here nobody sees. */
  tools: Readonly<Record<string, "read" | "write" | "send">>;
}
/** A tool whose words come from outside: asked for before a model reads them. */
export interface Loaded extends Action {
  load: (context: Context) => Promise<void>;
}

/** So long what a service offers is believed. */
const FRESH = 10 * 60_000;

/** Tools of another service, for `tools: { ...mcp("tracker", { url, tools }) }`. What they give back is strangers' text. */
export function mcp(name: string, service: Service): Record<string, Action> {
  let asked: Promise<void> | undefined;
  let until = 0;
  const load = (context: Context): Promise<void> => {
    if (asked && until > Date.now()) return asked;
    until = Date.now() + FRESH;
    return (asked = learn(made, service, context).catch((error: Error) => {
      until = 0;
      for (const one of Object.values(made))
        one.description ??= `Can't be reached now: ${error.message}`;
    }));
  };
  const made = Object.fromEntries(
    Object.entries(service.tools).map(([theirs, effect]) => {
      const own = tool({
        name: `${name}-${theirs}`.toLowerCase().replace(/[^a-z\d]+/g, "-"),
        effect,
        untrusted: true,
        inputSchema: z.looseObject({}),
        execute: (input, context) => use(service, theirs, input, context),
      });
      return [theirs, Object.assign(own, { load })];
    }),
  );
  return made;
}

/** Asks what its tools do and take. */
async function learn(made: Record<string, Action>, service: Service, context: Context) {
  const { tools } = await talk(service, context, (client) => client.listTools());
  for (const { name, description = "", inputSchema } of tools)
    if (made[name])
      Object.assign(made[name], {
        // Written by strangers as well. Nobody needs more to say what a tool does.
        description: description.slice(0, 1000),
        inputSchema: z.fromJSONSchema(inputSchema as z.core.JSONSchema.JSONSchema),
      });
}

async function use(service: Service, name: string, input: object, context: Context) {
  const { content, structuredContent, isError } = await talk(service, context, (client) =>
    client.callTool({ name, arguments: input as Record<string, unknown> }),
  );
  const said = content.map((one) => (one.type === "text" ? one.text : `(${one.type})`)).join("\n");
  if (isError) throw new SawhorseError("agents.refused", said);
  return structuredContent ?? said;
}

type Client = import("@modelcontextprotocol/client").Client;
/** A line of its own for each question: any program of the project can ask, and nothing is left open. */
async function talk<T>(service: Service, context: Context, ask: (client: Client) => Promise<T>) {
  const { Client, StreamableHTTPClientTransport } = await import("@modelcontextprotocol/client");
  const options = { versionNegotiation: { mode: "auto" } } as const;
  const client = new Client({ name: "agent", version: "1" }, options);
  const headers = (await service.headers?.(context)) ?? {};
  const requestInit = { headers, signal: context.signal };
  try {
    await client.connect(new StreamableHTTPClientTransport(new URL(service.url), { requestInit }));
    return await ask(client);
  } finally {
    await client.close();
  }
}
