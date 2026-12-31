import { useCallback, useContext, useEffect, useState } from "react";
import type { FieldInfo } from "../values.ts";
import { VisitContext, words } from "../visit.ts";

/** One thing that happened, as the server tells it. */
export interface Call {
  id: string;
  parent: string | null;
  name: string;
  who: string | null;
  input: unknown;
  output: unknown;
  trouble: string | null;
  status: "queued" | "running" | "waiting" | "begun" | "done" | "failed";
  at: string;
  ended: string | null;
  /** The question itself, when the project wrote one. */
  question?: string;
}

/** What a page knows of an agent. */
export interface AgentInfo {
  name: string;
  description?: string | undefined;
  /** What one may ask it first. */
  suggestions?: readonly string[] | undefined;
  /** By their names. In a browser each is a `ToolInfo`; where the code is checked, the tool itself. */
  tools?: Record<string, object> | undefined;
}
export interface ToolInfo {
  title?: string;
  fields?: readonly FieldInfo[];
}
export type Ask = <T>(path: string, body?: unknown, seen?: (it: Response) => void) => Promise<T>;

/** A refusal in the server's own words, and which fields it is about. */
export class AskError extends Error {
  readonly details: readonly { path: string | readonly string[]; message: string }[];
  constructor(message: string, details: unknown) {
    super(words.say(message));
    const all: AskError["details"] = Array.isArray(details) ? details : [];
    this.details = all.map((one) => ({ ...one, message: words.say(one.message) }));
  }
}

const JSON_TYPE = { "content-type": "application/json" };
/** Asks the server. An answer that isn't good is thrown with the server's own words. */
export const ask: Ask = async (path, body, seen) => {
  const { lang } = document.documentElement;
  const response = await fetch(path, {
    headers: { "x-language": lang, ...(body !== undefined && JSON_TYPE) },
    ...(body !== undefined && { method: "POST", body: JSON.stringify(body) }),
  });
  seen?.(response);
  const said = await response.json().catch(() => null);
  if (response.ok) return said;
  const error = said?.error;
  if (error?.code === "sign_in.again" && (await words.again())) return ask(path, body, seen);
  throw new AskError(error?.message ?? `The server said ${response.status}.`, error?.details);
};

/** Questions on their way. All parts of a page that want to know the same ask once. An answer isn't kept: whoever asks later gets a new one. */
const asking: Record<string, Promise<unknown>> = {};
const askOnce = <T>(path: string) =>
  (asking[path] ??= ask(path).finally(() => delete asking[path])) as Promise<T>;

/** What an address of the server answers, for a page: undefined until it is known, or when it was refused. */
export function useAsk<T>(path: string): T | undefined {
  const [said, setSaid] = useState(useContext(VisitContext).known(path) as T | undefined);
  useEffect(() => void askOnce<T>(path).then(setSaid, () => {}), [path]);
  return said;
}

/** Hears what the server tells. The browser opens a broken line again, but not one that was refused, as while the server is being replaced. */
export function listen(path: string, hear: (said: any) => void): () => void {
  let line: EventSource;
  let again: ReturnType<typeof setTimeout>;
  const open = () => {
    line = new EventSource(path);
    line.addEventListener("message", ({ data }) => hear(JSON.parse(data)));
    line.addEventListener("error", () => {
      if (line.readyState === EventSource.CLOSED) again = setTimeout(open, 3000);
    });
  };
  // A page one left stays in the browser's memory, with its line. Six of them, and nothing gets through any more.
  const rest = () => {
    clearTimeout(again);
    line.close();
  };
  const left = new AbortController();
  addEventListener("pagehide", rest, left);
  addEventListener("pageshow", ({ persisted }) => persisted && open(), left);
  open();
  return () => {
    left.abort();
    rest();
  };
}

export const isOver = ({ status }: Call): boolean => status === "done" || status === "failed";
/** What is one's own to answer: a question to a person, not a call that waits for another. */
export const isAsked = ({ status, name }: Call): boolean =>
  status === "waiting" && name.includes(":");

/** A call with all it called, as it moves, and the words that are being said right now. */
export function useCall(id: string | undefined, from = "/api/calls") {
  const [tree, setTree] = useState<Call[]>([]);
  const [saying, setSaying] = useState({ thought: 0, text: "" });
  const [trouble, setTrouble] = useState<string>();
  const load = useCallback(async () => {
    if (!id) return;
    try {
      const all = await ask<Call[]>(`${from}/${id}`);
      setTree(all.map((one) => ({ ...one, trouble: one.trouble && words.say(one.trouble) })));
      setTrouble(undefined);
    } catch (error) {
      setTrouble((error as Error).message);
    }
  }, [id, from]);

  const over = tree[0] !== undefined && isOver(tree[0]);
  useEffect(() => {
    void load();
    if (!id || over) return;
    return listen(`${from}/${id}/live`, (said: { thought?: number; text?: string } | null) => {
      if (!said?.thought) return void load();
      const { thought, text = "" } = said;
      setSaying((before) => ({
        thought,
        text: text && before.thought === thought ? before.text + text : text,
      }));
    });
  }, [id, from, over, load]);
  return { tree, saying: saying.text, trouble, load };
}
