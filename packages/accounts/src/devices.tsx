import { useEffect, useState } from "react";
import { Column, List, ListItem, Section, Text, useLanguage, useSay } from "sawhorse/react";
import { account, More, AccountPage, Quiet, useActions, useData } from "./own.tsx";
import { addPasskey, canPasskey } from "./passkey.ts";

type Session = { id: string; token: string; userAgent?: string; updatedAt: string };
const BROWSERS = {
  Edg: "Edge",
  OPR: "Opera",
  Firefox: "Firefox",
  Chrome: "Chrome",
  Safari: "Safari",
};
const SYSTEMS = ["iPhone", "iPad", "Android", "Windows", "Mac", "Linux"];
/** A short name for a device, such as "Firefox, Linux", from the long text that a browser sends. */
export function deviceOf(agent = ""): string {
  const browser = Object.entries(BROWSERS).find(([sign]) => agent.includes(sign))?.[1];
  const system = SYSTEMS.find((one) => agent.includes(one));
  return [browser, system].filter(Boolean).join(", ");
}

/** The page /account/devices: where the person is signed in, and their passkeys. */
export const Devices = () => (
  <AccountPage title="Devices" path="/account/devices">
    {(_, { session, passkeys }) => (
      <>
        <Sessions here={session} />
        {passkeys && <Passkeys />}
      </>
    )}
  </AccountPage>
);

const useDay = () => {
  const language = useLanguage();
  return (at: string) => new Date(at).toLocaleDateString(language, { dateStyle: "medium" });
};

function Sessions({ here }: { here: string | undefined }) {
  const say = useSay();
  const day = useDay();
  const [all = [], load] = useData<Session[]>("list-sessions");
  const { act, shown } = useActions(load);
  return (
    <>
      {shown}
      <List label={say("Devices")}>
        {all.map(({ id, token, userAgent, updatedAt }) => (
          <ListItem
            key={id}
            title={deviceOf(userAgent) || say("Another device")}
            description={id === here ? say("This device") : day(updatedAt)}
            {...(id !== here && {
              menu: (
                <More
                  does={{ "Sign out there": act(() => account("revoke-session", { token })) }}
                />
              ),
            })}
          />
        ))}
      </List>
      {all.length > 1 && (
        <Quiet
          says={say("Sign out everywhere else")}
          does={act(() => account("revoke-other-sessions", {}))}
        />
      )}
    </>
  );
}

function Passkeys() {
  const say = useSay();
  const day = useDay();
  const [all = [], load] = useData<{ id: string; name?: string; createdAt: string }[]>(
    "passkey/list-user-passkeys",
  );
  const { act, shown } = useActions(load);
  const [can, setCan] = useState(false);
  useEffect(() => setCan(canPasskey()), []);
  const add = {
    label: say("Add a passkey"),
    onPress: () => void act(() => addPasskey(deviceOf(navigator.userAgent)))(),
  };
  return (
    <Section title={say("Passkeys")} {...(can && { action: add })}>
      <Column>
        {shown}
        <Text>
          {say("Sign in with your finger, your face or the lock of your device, without a code.")}
        </Text>
        <List label={say("Passkeys")}>
          {all.map(({ id, name, createdAt }) => (
            <ListItem
              key={id}
              title={name || say("Another device")}
              description={day(createdAt)}
              menu={
                <More does={{ Remove: act(() => account("passkey/delete-passkey", { id })) }} />
              }
            />
          ))}
        </List>
      </Column>
    </Section>
  );
}
