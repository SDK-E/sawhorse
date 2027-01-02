import { useState } from "react";
import { useStrings } from "../provider.tsx";
import type { Status } from "../status.tsx";
import { ask, type Call } from "./client.ts";

/** An action as the code has it: what it is called, what it takes and what it gives. */
interface Doable<G, O> {
  name: string;
  inputSchema?: { "~standard": { types?: { input: G } | undefined } } | undefined;
  execute?(input: unknown, context: unknown): Promise<O> | O;
}
/** What a page has of an action. */
export interface Doing<G, O> {
  /** Does it and gives what came out, `null` when there is nothing to say. When it fails or waits for a yes it gives `undefined`, and `status` says why. */
  run: (...input: undefined extends G ? [G?] : [G]) => Promise<O | undefined>;
  loading: boolean;
  /** For a button. */
  status: Status | undefined;
  error: Error | undefined;
}

/** Sends something to the server and keeps how it stands. */
export function useSending(path: string) {
  const { asked, begun } = useStrings();
  const [now, setNow] = useState<{ loading?: boolean; error?: Error; call?: Call }>({});
  const send = async (input: unknown = {}): Promise<Call | undefined> => {
    setNow({ loading: true });
    try {
      const call = await ask<Call>(path, await input);
      setNow({ call });
      return call;
    } catch (error) {
      setNow({ error: error as Error });
    }
  };
  const { loading = false, error, call } = now;
  const going = { waiting: asked, queued: begun }[call?.status as "waiting"];
  const text = error?.message ?? going;
  return { send, loading, error, call, status: text ? { text, urgent: !!error } : undefined };
}

/** An action for a button of your own. What goes wrong is kept, not thrown. */
export function useAction<G, O>({ name }: Doable<G, O>): Doing<G, O> {
  const { send, call: _, ...state } = useSending(`/api/actions/${name}`);
  const run = async (...[input]: unknown[]) => {
    const made = await send(input);
    return (made?.status === "done" ? (made.output ?? null) : undefined) as O;
  };
  return { run, ...state };
}
