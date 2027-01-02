import {
  Button,
  Column,
  ConfirmButtons,
  Menu,
  Page,
  Sheet,
  Text,
  NotFound,
  ask,
  useAsk,
  useSay,
  type User,
} from "sawhorse/react";
import { type FormEvent, type ReactNode, useCallback, useEffect, useState } from "react";

/** Who is signed in, and what this project has for them. */
export interface Ways {
  user: User | null;
  /** The id of this session, and of the organization they work in. */
  session?: string;
  place?: string;
  organizations: boolean;
  apiKeys: boolean;
  passkeys: boolean;
  /** Companies may sign in with their own login, by the add-on that brings `/account/company-login`. */
  companies?: boolean;
}

/** Asks an address below /api/auth. */
export const account = <T,>(path: string, body?: unknown): Promise<T> =>
  ask<T>(`/api/auth/${path}`, body);

/** What an address below /api/auth answers, and a function that asks again. */
export function useData<T>(path: string): [T | undefined, () => Promise<void>] {
  const [said, setSaid] = useState<T>();
  const load = useCallback(() => account<T>(path).then(setSaid, () => {}), [path]);
  useEffect(() => void load(), [load]);
  return [said, load];
}

/** The question before something that can't be taken back. */
interface Confirmation {
  title: string;
  says: string;
  confirm: string;
  does: () => Promise<unknown>;
}

/** For the buttons of these pages: `act` does something at once, `sure` asks first. Put `shown` on the page: it is the question, or what went wrong. */
export function useActions(after: () => unknown = () => {}) {
  const say = useSay();
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [grave, sure] = useState<Confirmation>();
  const close = () => sure(undefined);
  const act = (work: () => Promise<unknown>) => async (event?: FormEvent) => {
    event?.preventDefault();
    setLoading(true);
    setError(null);
    try {
      await work();
      close();
      await after();
    } catch (caught) {
      // The browser's own words, for whoever closed its window, are for programmers.
      const isTheirs = caught instanceof DOMException;
      setError(isTheirs ? say("It failed. Try it again.") : (caught as Error).message);
    }
    setLoading(false);
  };
  const shown = grave ? (
    <Sheet open title={say(grave.title)} onClose={close}>
      <Column>
        <Text>{say(grave.says)}</Text>
        <ConfirmButtons
          confirm={{ label: say(grave.confirm), loading, onPress: () => void act(grave.does)() }}
          cancel={{ label: say("Cancel"), onPress: close }}
          status={error ? { text: error, urgent: true } : undefined}
        />
      </Column>
    </Sheet>
  ) : (
    error && <Text strong>{error}</Text>
  );
  return { act, sure, shown, error, loading };
}

export const Quiet = ({ says, does }: { says: string; does: () => unknown }) => (
  <Button variant="ghost" onPress={() => void does()}>
    {says}
  </Button>
);

/** The menu of a line in a list: `{ "Sign out there": work }`. */
export function More({ does }: { does: Record<string, () => unknown> }) {
  const say = useSay();
  const items = Object.entries(does).map(([label, work]) => ({
    label: say(label),
    onPress: () => void work(),
  }));
  return <Menu accessibilityLabel={say("More")} items={items} />;
}

interface FormSheetProps {
  title: string;
  /** The words on its button. */
  submit: string;
  work: () => Promise<unknown>;
  onDone: () => unknown;
  onClose: () => void;
  children: ReactNode;
}
/** A form in a sheet on top of the page. */
export function FormSheet({ title, submit, work, onDone, onClose, children }: FormSheetProps) {
  const say = useSay();
  const { act, shown, loading } = useActions(onDone);
  return (
    <Sheet open title={say(title)} onClose={onClose}>
      <form onSubmit={(event) => void act(work)(event)}>
        <Column>
          {shown}
          {children}
          <Button type="submit" loading={loading}>
            {say(submit)}
          </Button>
        </Column>
      </form>
    </Sheet>
  );
}

interface AccountPageProps {
  title: string;
  path: string;
  /** The page is "not found" when the project doesn't have this. */
  needs?: "organizations" | "apiKeys";
  children: (user: User, ways: Ways) => ReactNode;
}
/** The frame of each page here. Somebody who isn't signed in gets a link to do so, and comes back. */
export function AccountPage({ title, path, needs, children }: AccountPageProps) {
  const say = useSay();
  const ways = useAsk<Ways>("/api/auth/ways");
  if (!ways) return null;
  if (needs && !ways[needs]) return <NotFound />;
  const back = path !== "/account" && { back: { label: say("Your account"), href: "/account" } };
  return (
    <Page title={say(title)} {...(ways.user && back)}>
      {ways.user ? (
        children(ways.user, ways)
      ) : (
        <Button href={`/sign-in?back=${path}`}>{say("Sign in")}</Button>
      )}
    </Page>
  );
}
