import { Button, Column, Page, Text, TextField } from "@sdk-e/sawhorse-screens";
import { useSay, useSearchParams } from "@sdk-e/sawhorse-screens/live";
import { useEffect, useState } from "react";
import { signInByPasskey, canPasskey } from "./passkey.ts";
import { account, param, Quiet, useAttempt, useWays, type User, type Ways } from "./ways.tsx";

/** The page to go back to. An address on another site is ignored. */
const before = (): string => {
  const { origin, href } = new URL(param("back") ?? "/", location.origin);
  return origin === location.origin ? href : "/";
};
async function goOn(): Promise<void> {
  const invitationId = param("invitation");
  if (invitationId) await account("organization/accept-invitation", { invitationId });
  location.assign(before());
}
const leave = () => account("sign-out", {}).then(() => location.assign("/"));
/** To a login elsewhere, and back from there. */
async function goTo(path: string, whose: object): Promise<void> {
  const callbackURL = param("invitation") ? location.href : before();
  const ends = { callbackURL, errorCallbackURL: location.href };
  location.assign((await account<{ url: string }>(`sign-in/${path}`, { ...whose, ...ends })).url);
}
/** Who was there just now and came back without being signed in. */
const TRIED = "sawhorse.company-login";
/** Whether the company of this address has a login of its own. Most have none, and then a code is sent. So it is when theirs was tried and brought nobody in. */
async function goToCompany(email: string): Promise<boolean> {
  const [tried, at] = sessionStorage.getItem(TRIED)?.split(" ") ?? [];
  sessionStorage.removeItem(TRIED);
  if (tried === email && Date.now() - Number(at) < 300_000) return false;
  return goTo("sso", { email }).then(
    () => (sessionStorage.setItem(TRIED, `${email} ${Date.now()}`), true),
    () => false,
  );
}

/** The page /sign-in. Somebody who is signed in already sees whose account it is. */
export default function SignIn() {
  const ways = useWays();
  const say = useSay();
  if (!ways) return null;
  if (ways.user) return <SignedIn {...ways.user} />;
  return (
    <Page title={say("Sign in")}>
      <SignInWays {...ways} done={goOn} />
    </Page>
  );
}

function SignedIn({ name, email }: User) {
  const say = useSay();
  const isInvited = useSearchParams().has("invitation");
  const { error, attempt } = useAttempt();
  return (
    <Page title={name || email}>
      {error && <Text strong>{error}</Text>}
      <Button onPress={() => void attempt(goOn)()}>
        {say(isInvited ? "Accept the invitation" : "Go on")}
      </Button>
      <Quiet says={say("Sign out")} does={attempt(leave)} />
    </Page>
  );
}

const ADDRESS = { type: "email", autoComplete: "email" } as const;
const CODE = { inputMode: "numeric", autoComplete: "one-time-code" } as const;

interface SignInWaysProps extends Ways {
  /** The address, when we know who has to sign in. */
  known?: string | undefined;
  done: () => Promise<void>;
}
/** All ways to sign in here: a code by mail, a passkey, other accounts. */
export function SignInWays({
  mail,
  providers,
  passkeys,
  companies = false,
  known,
  done,
}: SignInWaysProps) {
  const say = useSay();
  const { error, loading, attempt } = useAttempt();
  const [can, setCan] = useState(false);
  useEffect(() => setCan(passkeys && canPasskey()), [passkeys]);
  return (
    <>
      {!mail && error && <Text strong>{error}</Text>}
      {mail && <ByMail {...{ known, done, companies, error, loading, attempt }} />}
      {can && (
        <Quiet says={say("Use a passkey")} does={attempt(() => signInByPasskey().then(done))} />
      )}
      {providers.map((one) => (
        <Quiet
          key={one}
          says={say(`Go on with ${title(one)}`)}
          does={attempt(() => goTo("social", { provider: one }))}
        />
      ))}
      {!mail && !providers.length && <Text>{say("Signing in isn't set up here yet.")}</Text>}
    </>
  );
}

type ByMailProps = Pick<SignInWaysProps, "known" | "done" | "companies"> &
  ReturnType<typeof useAttempt>;
function ByMail({ known = "", done, companies, error, loading, attempt }: ByMailProps) {
  const say = useSay();
  const [typed, setTyped] = useState(known);
  const [email, setEmail] = useState("");
  const next = async () => {
    if (email) return account("sign-in/email-otp", { email, otp: typed.trim() }).then(done);
    if (companies && (await goToCompany(typed))) return;
    await account("email-otp/send-verification-otp", { email: typed, type: "sign-in" });
    setEmail(typed);
    setTyped("");
  };
  return (
    <form onSubmit={(event) => void attempt(next)(event)}>
      <Column>
        {known && !email ? (
          <Text>{error ?? known}</Text>
        ) : (
          <TextField
            key={email}
            {...(email ? CODE : ADDRESS)}
            label={say(email ? `The code we sent to ${email}` : "Your mail address")}
            value={typed}
            onChange={setTyped}
            error={error ?? undefined}
          />
        )}
        <Button type="submit" loading={loading}>
          {say(email ? "Sign in" : "Send me a code")}
        </Button>
        {email && (
          <Quiet
            says={say("Another address, or a new code")}
            does={() => {
              setEmail("");
              setTyped(known);
            }}
          />
        )}
      </Column>
    </form>
  );
}

const title = (name: string) => name[0]!.toUpperCase() + name.slice(1);
