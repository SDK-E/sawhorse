import type { Action, Schema } from "./action.ts";
import { wordsOf } from "./field.ts";
import { doable, type Thing } from "./http.ts";
import { forbidden, type Asker } from "./rights.ts";

type Json = Record<string, unknown>;
/** Something a program outside may start, or a list it may read. */
export interface Offer {
  kind: string;
  /** Its name in the address. */
  name: string;
  title: string;
  description: string;
  /** What it takes, as JSON Schema: always an object. */
  input: Json;
  /** What is started. For a model: its list. */
  action: Action;
}

const KINDS = ["action", "workflow", "agent", "model"];

/** Only what this person may do, and of that only what the key of their program is for. */
export function offersIn(things: readonly Thing[], by: Asker, only?: readonly string[]): Offer[] {
  return things.flatMap(({ kind, name, description = "", made }) => {
    const action = doable(things, kind === "model" ? `list-${name}` : name);
    if (!KINDS.includes(kind) || !action || forbidden(by, action)) return [];
    if (only && !only.includes(action.name)) return [];
    const title = "title" in made ? made.title : wordsOf(name);
    return [{ kind, name, title, description, input: formOf(action.inputSchema), action }];
  });
}

const formOf = (schema: Schema | undefined): Json => ({
  type: "object",
  properties: {},
  ...schema?.["~standard"].jsonSchema?.input({ target: "draft-2020-12" }),
});

const holds = (schema: Json) => ({ content: { "application/json": { schema } } });
const CALL = {
  type: "object",
  required: ["id", "status"],
  properties: {
    id: { type: "string" },
    status: {
      enum: ["queued", "running", "waiting", "done", "failed"],
      description: "waiting: a person has to say yes first.",
    },
    output: { description: "What came of it." },
    trouble: { type: ["string", "null"], description: "Why it failed." },
  },
};
const called = { $ref: "#/components/schemas/Call" };

/** The addresses, as OpenAPI describes them: for other programs, and for whoever writes one. */
export const describeOffers = (name: string, offers: readonly Offer[]): Json => ({
  openapi: "3.1.1",
  info: { title: name, version: "1" },
  security: [{ key: [] }],
  paths: {
    ...Object.fromEntries(
      offers.map((offer) => [`/api/${offer.kind}s/${offer.name}`, pathOf(offer)]),
    ),
    "/api/calls/{id}": {
      get: {
        summary: "What became of a call, and of all it called",
        parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
        responses: {
          200: { description: "The call first", ...holds({ type: "array", items: called }) },
        },
      },
    },
  },
  components: {
    schemas: { Call: CALL },
    securitySchemes: { key: { type: "http", scheme: "bearer" } },
  },
});

function pathOf({ kind, name, title, description, input, action }: Offer): Json {
  const about = { operationId: action.name, summary: title, description, tags: [kind] };
  if (kind === "model")
    return {
      get: {
        ...about,
        parameters: [{ name: "options", in: "query", description: "As JSON.", ...holds(input) }],
        responses: {
          200: {
            description: `Records of ${name}`,
            ...holds({ type: "array", items: { type: "object" } }),
          },
        },
      },
    };
  return {
    post: {
      ...about,
      requestBody: { required: true, ...holds(input) },
      responses: {
        200: {
          description: kind === "action" ? "What came of it" : "It has begun",
          ...holds(called),
        },
        default: { description: "What went wrong: `{ error: { code, message } }`" },
      },
    },
  };
}
