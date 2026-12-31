import type { Context } from "@sdk-e/sawhorse-core";
import type { ModelMessage, UserContent } from "ai";
import { rowOf } from "./money.ts";

type Open = (
  id: string,
) => Promise<{ name: string; size: number; type?: string | undefined; content: Response }>;
let open: Open | undefined;
/** Where the files of a project are. It gives this person only what they may have. */
export const useFiles = (how: Open): void => void (open = how);

/** A message with its files. Only their ids are kept: whoever may no longer have one can't have it read again. */
export const withFiles = (text: string, ids: readonly string[] = []): UserContent =>
  ids.length === 0
    ? text
    : [
        { type: "text", text },
        ...ids.map((id) => ({
          type: "file" as const,
          mediaType: "application/octet-stream",
          data: { type: "reference" as const, reference: { sawhorse: id } },
        })),
      ];

/** What a model gets of a file: its bytes, its words, or why neither. */
interface Paper {
  name: string;
  kind: string;
  type: string;
  bytes?: Uint8Array;
  text?: string;
}
export type Papers = Map<string, Paper>;

const MOST = 20_000_000;
const LETTERS = 200_000;
const idOf = (part: Exclude<UserContent, string>[number]): string | undefined =>
  part.type === "file"
    ? (part.data as { reference?: { sawhorse?: string } }).reference?.sawhorse
    : undefined;

/** Brings the files of these messages that aren't there yet. */
export async function bring(
  papers: Papers,
  messages: ModelMessage[],
  { read }: Context,
): Promise<void> {
  for (const { role, content } of messages)
    if (role === "user" && typeof content !== "string")
      for (const id of content.map(idOf))
        if (id && !papers.has(id)) papers.set(id, await read(() => paperOf(id)));
}

async function paperOf(id: string): Promise<Paper> {
  const file = await open?.(id).catch(() => undefined);
  if (!file) return { name: "a file", kind: "gone", type: "" };
  const { name, size, content, type = "" } = file;
  const [, kind = ""] = /^(image|audio|video|application\/pdf)/.exec(type) ?? [];
  if (size > MOST) {
    await content.body?.cancel();
    return { name, kind: "too big to be read", type };
  }
  const bytes = await content.bytes();
  if (kind) return { name, kind: kind.replace("application/", ""), type, bytes };
  try {
    const text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    return { name, kind: "text", type, text: text.slice(0, LETTERS) };
  } catch {
    return { name, kind: `${type}, which can't be read here`, type };
  }
}

/** So many tokens they are, guessed high. */
export const readsOfPapers = (papers: Papers): number =>
  [...papers.values()].reduce((sum, paper) => sum + readsOf(paper), 0);
const readsOf = ({ kind, bytes, text = "" }: Paper): number =>
  kind === "image" ? 2000 : bytes ? Math.max(2000, bytes.length / 20) : text.length / 3;

/** The messages as this model can read them. What it can't see it is told of. */
export async function shownTo(
  model: string,
  messages: ModelMessage[],
  papers: Papers = new Map(),
): Promise<ModelMessage[]> {
  if (papers.size === 0) return messages;
  const [, , , , , sees = "image pdf"] = (await rowOf(model)) ?? [];
  return messages.map((message): ModelMessage => {
    if (message.role !== "user" || typeof message.content === "string") return message;
    const content = message.content.flatMap((part): typeof message.content => {
      const id = idOf(part);
      const paper = id && papers.get(id);
      if (!paper) return [part];
      const { name, kind, type: mediaType, bytes, text } = paper;
      const about = `The file "${name}", with the id ${id}`;
      if (text !== undefined) return [{ type: "text", text: `${about}:\n${text}` }];
      if (!bytes || !sees.includes(kind))
        return [{ type: "text", text: `${about}. You can't see it: ${kind}.` }];
      return [
        { type: "text", text: `${about}:` },
        { type: "file", data: bytes, mediaType, filename: name },
      ];
    });
    return { ...message, content };
  });
}
