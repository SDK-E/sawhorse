// What Claude, ChatGPT and other programs that speak MCP see of a project: the tools of the person whose key they have.
import { SawhorseError, type Action, type Call } from "@sdk-e/sawhorse-core";
import type { Outside } from "@sdk-e/sawhorse-core/http";
import { answerOf } from "./act.ts";
import type { CallToolResult, Tool } from "@modelcontextprotocol/server";

/** So long a program is kept waiting. After that it gets a number to ask with. */
const PATIENCE = 25_000;
const LOOK = "look-up-call";
const LOOK_UP: Tool = {
  name: LOOK,
  description: "What became of something that was started before and had not ended yet.",
  inputSchema: { type: "object", required: ["id"], properties: { id: { type: "string" } } },
  annotations: { readOnlyHint: true },
};

/** Answers one request. Nothing is kept between two of them. */
export async function answerMcp(request: Request, outside: Outside): Promise<Response> {
  const { createMcpHandler, Server } = await import("@modelcontextprotocol/server");
  const { fetch } = createMcpHandler(() => {
    const about = { name: outside.name, version: "1" };
    const server = new Server(about, { capabilities: { tools: {} } });
    server.setRequestHandler("tools/list", () => ({ tools: [...toolsOf(outside), LOOK_UP] }));
    server.setRequestHandler("tools/call", async ({ params }) =>
      use(outside, params.name, params.arguments ?? {}).catch(refused),
    );
    return server;
  });
  return fetch(request);
}

const toolsOf = ({ offers }: Outside): Tool[] =>
  offers.map(({ title, description, input, action: { name, effect } }) => ({
    name,
    title,
    description,
    inputSchema: input as Tool["inputSchema"],
    annotations: { readOnlyHint: effect === "read", openWorldHint: effect === "send" },
  }));

async function use(
  { offers, machine, by, get }: Outside,
  name: string,
  input: Record<string, unknown>,
): Promise<CallToolResult> {
  const offer = offers.find(({ action }) => action.name === name);
  if (!offer && name !== LOOK) throw new SawhorseError("not_found", `There is no ${name}.`);
  const { id } = offer
    ? await machine.start(offer.action, input, by)
    : await get(String(input["id"]));
  let timer: NodeJS.Timeout | undefined;
  const late = new Promise<void>((go) => (timer = setTimeout(go, PATIENCE)));
  await Promise.race([machine.settled(id), late]).finally(() => clearTimeout(timer));
  const said = told(await get(id), offer?.action);
  // With its number it can be taken back or looked up later.
  if (offer && offer.action.effect !== "read")
    said.content.push({ type: "text", text: `This was call ${id}.` });
  return said;
}

const says = (text: string, isError = false): CallToolResult => ({
  content: [{ type: "text", text }],
  isError,
});

function told({ id, status, output, trouble }: Call, made?: Action): CallToolResult {
  if (status === "done")
    return says(JSON.stringify((made ? answerOf(made, output) : output) ?? "Done."));
  if (status === "failed") return says(trouble ?? "It failed.", true);
  const why =
    status === "waiting"
      ? "A person has to say yes first, in the project itself."
      : "It is still at work.";
  return says(`${why} Not done yet. Ask later with ${LOOK} and the id "${id}".`);
}

const refused = (error: unknown): CallToolResult => {
  if (SawhorseError.is(error)) return says(error.message, true);
  throw error;
};
