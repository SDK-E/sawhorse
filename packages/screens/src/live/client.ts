import { useCallback, useEffect, useState } from "react";
import type { FieldInfo } from "../values.ts";
import { words } from "../visit.ts";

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
export type Ask = <T>(
  path: string,
  body?: unknown,
  seen?: (it: Response) => void,
  headers?: Record<string, string>,
) => Promise<T>;
/** What can be done about a refusal, by its code: it gives the headers to send the same again with, once. Nothing: the refusal stays. */
export const secondTry: Record<
  string,
  (details: unknown) => Promise<Record<string, string> | undefined>
> = {};

/** A refusal in the server's own words, and which fields it is about. */
export class AskError extends Error {
  readonly details: readonly { path: string | readonly string[]; message: string }[];
  /** Which refusal it is, such as `not_found`. */
  readonly code: string;
  /** As HTTP counts them: 404. */
  readonly status: number;
  constructor(message: string, details: unknown, code = "", status = 0) {
    super(words.say(message));
    this.code = code;
    this.status = status;
    const all: AskError["details"] = Array.isArray(details) ? details : [];
    this.details = all.map((one) => ({ ...one, message: words.say(one.message) }));
  }
}

/** Questions on their way: the parts of a page that want to know the same at the same moment ask once. No answer is kept, so whoever asks later gets a new one. */
export const asking = new Map<string, Promise<Response>>();
/** A server refuses an address of more than 16,000 letters, and some on the way much shorter ones. */
const LONGEST = 6000;
/** What goes out: a question about records that is too long for an address is sent, and answered the same. */
function sending(path: string, body: unknown): [address: string, body: unknown] {
  const at = path.indexOf("?options=");
  if (body !== undefined || path.length <= LONGEST || at < 0) return [path, body];
  return [path.slice(0, at), { options: JSON.parse(decodeURIComponent(path.slice(at + 9))) }];
}

async function answerTo(code: string, details: unknown) {
  if (code === "sign_in.again") return (await words.again()) ? {} : undefined;
  return secondTry[code]?.(details);
}

/** The seconds of a moment in an address. */
const SECONDS = /(?<=T\d\d(?::|%3A)\d\d)(?::|%3A)[\d.]+|(?<=\b1\d{7})\d{5}\b/g;
const asked = new Map<string, { last: string; since: number; many: number }>();
/** Whether a page asks with the moment it is drawn at. Each answer draws it again, a moment later, so it would never come to an end. */
function isEndless(path: string): boolean {
  const shape = path.replace(SECONDS, "…");
  if (shape === path) return false;
  const now = performance.now();
  const before = asked.get(shape);
  const one = before && now - before.since < 5000 ? before : { last: "", since: now, many: 0 };
  asked.set(shape, one);
  if (one.last !== path) one.many++;
  one.last = path;
  if (one.many === 20)
    console.error(
      `The page asks with another moment each time it is drawn, so it is drawn without end. It stopped asking. Take useNow() or useToday(), which stand still while it is drawn: ${decodeURIComponent(path)}`,
    );
  return one.many >= 20;
}

/** Asks the server. An answer that isn't good is thrown with the server's own words. */
export const ask: Ask = (path, body, ...more) =>
  // Without an answer nothing is drawn again.
  body === undefined && isEndless(path) ? new Promise(() => {}) : send(path, body, ...more);
const send: Ask = async (path, body, seen, headers) => {
  const isChange = body !== undefined;
  const [address, sent] = sending(path, body);
  const going =
    (!isChange && asking.get(path)) ||
    fetch(address, {
      method: sent !== undefined ? "POST" : "GET",
      headers: {
        "x-language": document.documentElement.lang,
        "content-type": "application/json",
        ...headers,
      },
      body: JSON.stringify(sent),
      // After a change, or once somebody else is signed in, nobody gets an answer to an older question.
    }).finally(() => (isChange ? asking.clear() : asking.delete(path)));
  if (!isChange) asking.set(path, going);
  const response = (await going).clone();
  seen?.(response);
  const said = await response.json().catch(() => null);
  if (response.ok) return said;
  const { code, message, details } = said?.error ?? {};
  const more = headers ? undefined : await answerTo(code, details);
  if (more) return ask(path, body, seen, more);
  const { status } = response;
  throw new AskError(message ?? `The server said ${status}.`, details, code, status);
};

/** Whether the server has nothing to give for this, to this person: it isn't there, isn't for them, or the question is wrong. Asking again changes nothing, unlike with a broken network. */
export const isNothing = (status: number): boolean =>
  [400, 401, 403, 404, 410, 422].includes(status);

/** Hears what the server tells. The browser opens a broken line again, but not one that was refused, as while the server is being replaced. */
export function listen(path: string, hear: (said: any) => void, lost?: () => void): () => void {
  let line: EventSource;
  let again: ReturnType<typeof setTimeout>;
  const open = () => {
    line = new EventSource(path);
    line.addEventListener("message", ({ data }) => hear(JSON.parse(data)));
    line.addEventListener("error", () => {
      lost?.();
      if (line.readyState === EventSource.CLOSED) again = setTimeout(open, 3000);
    });
  };
  // A page one left stays in the browser's memory, with its line. Six of them, and nothing gets through any more.
  const rest = () => {
    clearTimeout(again);
    line.close();
    lost?.();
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
