import { useEffect, useState } from "react";
import {
  ask,
  Column,
  ConfirmButtons,
  NotFound,
  Page,
  Text,
  useAsk,
  useSay,
  useUser,
} from "sawhorse/react";

const SCOPES: Readonly<Record<string, string>> = {
  profile: "Your name and your picture",
  email: "Your mail address",
  roles: "What you may do here",
  offline_access: "All this also while you are away",
};

/** The page /allow: asks whether another program may know who somebody is. */
export default function Allow() {
  const [asked, setAsked] = useState("");
  useEffect(() => setAsked(location.search), []);
  return asked && <Question asked={asked} />;
}

function Question({ asked }: { asked: string }) {
  const say = useSay();
  const user = useUser();
  const query = new URLSearchParams(asked);
  const id = encodeURIComponent(query.get("client_id") ?? "");
  const program = useAsk<{ client_name?: string }>(
    `/api/auth/oauth2/public-client?client_id=${id}`,
  );
  const [error, setError] = useState("");
  // Another site could show this page in an invisible frame and make people press "Allow" (clickjacking).
  if (window.top !== window.self) return <NotFound />;
  if (!program || !user) return null;
  const name = program.client_name ?? id;
  const answer = (accept: boolean) => () =>
    void ask<{ url: string }>("/api/auth/oauth2/consent", {
      accept,
      oauth_query: asked.slice(1),
    }).then(
      ({ url }) => location.assign(url),
      ({ message }: Error) => setError(message),
    );
  const known = (query.get("scope") ?? "").split(" ").flatMap((one) => SCOPES[one] ?? []);
  return (
    <Page title={say("Go on to {name}?").replace("{name}", name)}>
      <Column>
        <Text>{user.email}</Text>
        <Text>{say("It wants to know:")}</Text>
        <ul>
          {known.map((one) => (
            <li key={one}>{say(one)}</li>
          ))}
        </ul>
        <ConfirmButtons
          confirm={{ label: say("Allow"), onPress: answer(true) }}
          cancel={{ label: say("Don't allow"), onPress: answer(false) }}
          status={error ? { text: error, urgent: true } : undefined}
        />
      </Column>
    </Page>
  );
}
