import { type ReactNode, useState } from "react";
import {
  Button,
  Column,
  LanguagePicker,
  List,
  ListItem,
  Row,
  Section,
  Text,
  TextField,
  useSay,
  type User,
} from "sawhorse/react";
import { account, AccountPage, Quiet, useActions, type Ways } from "./own.tsx";

/** The page /account: the name, links to the other pages, and the person's data. `children` stand under the name. */
export const Account = ({ children }: { children?: ReactNode }) => (
  <AccountPage title="Your account" path="/account">
    {(user, ways) => (
      <>
        <Name {...user} />
        <LanguagePicker />
        {children}
        <Links {...ways} />
        <YourData />
      </>
    )}
  </AccountPage>
);

function Name({ name, email }: User) {
  const say = useSay();
  const { act, shown, loading } = useActions(() => setSaved(true));
  const [typed, setTyped] = useState(name);
  const [saved, setSaved] = useState(false);
  const save = act(() => account("update-user", { name: typed.trim() }));
  return (
    <form onSubmit={(event) => void save(event)}>
      <Column>
        <Text>{email}</Text>
        {shown}
        <TextField
          label={say("Your name")}
          autoComplete="name"
          value={typed}
          onChange={(to) => {
            setTyped(to);
            setSaved(false);
          }}
          status={saved ? say("Saved") : undefined}
        />
        <Row>
          <Button type="submit" loading={loading}>
            {say("Save")}
          </Button>
          <Quiet
            says={say("Sign out")}
            does={act(() => account("sign-out", {}).then(() => location.assign("/")))}
          />
        </Row>
      </Column>
    </form>
  );
}

function Links({ organizations, apiKeys, passkeys }: Ways) {
  const say = useSay();
  const devices = passkeys ? "Devices and passkeys" : "Devices";
  return (
    <List label={say("Your account")}>
      <ListItem title={say(devices)} href="/account/devices" />
      {organizations && <ListItem title={say("Organization")} href="/account/organization" />}
      {apiKeys && <ListItem title={say("Keys for programs")} href="/account/keys" />}
    </List>
  );
}

async function downloadCopy(): Promise<void> {
  const copy = new Blob([JSON.stringify(await account("copy"), null, 2)]);
  const link = Object.assign(document.createElement("a"), {
    href: URL.createObjectURL(copy),
    download: "my-data.json",
  });
  link.click();
  URL.revokeObjectURL(link.href);
}

function YourData() {
  const say = useSay();
  const { act, sure, shown } = useActions();
  const forget = () =>
    sure({
      title: "Delete your account?",
      says: "Your account and all that is yours here will be gone. Nobody can bring it back.",
      confirm: "Delete it all",
      does: () => account("forget-me", {}).then(() => location.assign("/")),
    });
  return (
    <Section title={say("Your data")}>
      {shown}
      <Row>
        <Quiet says={say("Get a copy of all of it")} does={act(downloadCopy)} />
        <Quiet says={say("Delete your account")} does={forget} />
      </Row>
    </Section>
  );
}
