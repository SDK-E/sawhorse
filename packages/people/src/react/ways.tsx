import { Button } from "@sdk-e/sawhorse-screens";
import { ask, useAsk, useSay, useSearchParams, type Ask } from "@sdk-e/sawhorse-screens/live";
import { type FormEvent, useState } from "react";

/** Somebody who signed in. `roles` is for what a page shows: what they may do is decided by the action. */
export type User = { id: string; email: string; name: string; roles: string[] };
/** Who is signed in, and what this project has for them. */
export interface Ways {
  user: User | null;
  mail: boolean;
  providers: string[];
  passkeys: boolean;
  /** Who has no name yet is asked for one. */
  names?: boolean;
  /** Companies may sign in with their own login. */
  companies?: boolean;
}

/** Asks an address below /api/auth/. */
export const account: Ask = (path, body) => ask(`/api/auth/${path}`, body);
export const useWays = (): Ways | undefined => useAsk<Ways>("/api/auth/ways") ?? undefined;
/** Who is signed in: null for a guest, undefined while it isn't known yet. */
export const useUser = (): User | null | undefined => useWays()?.user;
/** A value from the address of the page, such as `back` in `/sign-in?back=/orders`. For a press: what is drawn takes `useSearchParams`, which the server knows too. */
export const param = (name: string): string | null =>
  new URLSearchParams(globalThis.location?.search).get(name);

/** Why somebody came back here from another login without being signed in, by what its address says. */
const WHY: Record<string, string> = {
  COMPANY_LOGIN_ONLY: "Your company wants you to sign in with its own login.",
  NOT_IN: "This address may not come in here. Ask whoever runs it.",
  NOT_THEIR_ADDRESS: "This address doesn't belong to the company whose login was used.",
  access_denied: "You didn't go on there. Try it again, or another way.",
};

/** For buttons: `attempt(work)` runs it on a press, and `error` says what went wrong. */
export function useAttempt() {
  const say = useSay();
  const why = useSearchParams().get("error");
  const [error, setError] = useState(why && say(WHY[why] ?? "It failed. Try it again."));
  const [loading, setLoading] = useState(false);
  const attempt = (work: () => Promise<unknown>) => async (event?: FormEvent) => {
    event?.preventDefault();
    setLoading(true);
    setError(null);
    await work().catch((caught: Error) =>
      // The browser's own words, for whoever closed its window, are for programmers.
      setError(caught instanceof DOMException ? say("It failed. Try it again.") : caught.message),
    );
    setLoading(false);
  };
  return { error, loading, attempt };
}

export const Quiet = ({ says, does }: { says: string; does: () => unknown }) => (
  <Button variant="ghost" onPress={() => void does()}>
    {says}
  </Button>
);
