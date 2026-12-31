import { useState } from "react";
import { ask, Button, EmptyState, List, ListItem, Sheet, StatusText } from "sawhorse/react";
import { Column, Text, TextField, useAsk, useUser } from "sawhorse/react";
import type { Account } from "./answers.ts";

export type { Account };
const at = (service: string): string => `/api/integrations/${service}`;

/** What this person can link and what is linked, for a page of your own. `link` leaves the page, unless a key is given. */
export function useAccounts() {
  const first = useAsk<Account[]>("/api/integrations");
  const [now, setNow] = useState<Account[]>();
  const tell = async (service: string, key?: string) =>
    setNow(await ask<Account[]>(at(service), { key }));
  return {
    accounts: now ?? first ?? [],
    async link(service: string, key?: string) {
      if (key !== undefined) return tell(service, key);
      const back = location.pathname + location.search;
      location.assign(`${at(service)}/link?${new URLSearchParams({ back })}`);
    },
    unlink: (service: string) => tell(service),
  };
}

/** The accounts at outside services, with a way to link and unlink each. `only`: these. */
export function Accounts({ only }: { only?: readonly string[] }) {
  const { accounts, link, unlink } = useAccounts();
  const nothing = useUser() === null ? "Sign in first." : "Nothing to link here.";
  const [asks, setAsks] = useState<Account>();
  const [wrong, setWrong] = useState("");
  const tried = (work: Promise<unknown>) =>
    work.then(
      () => (setWrong(""), setAsks(undefined)),
      (error: Error) => setWrong(error.message),
    );
  const press = (one: Account) => {
    if (one.account && !one.trouble) return tried(unlink(one.service));
    return one.key ? setAsks(one) : tried(link(one.service));
  };
  return (
    <>
      <List label="Accounts" empty={<EmptyState title={nothing} />}>
        {accounts
          .filter(({ service }) => !only || only.includes(service))
          .map((one) => (
            <One key={one.service} {...{ one }} onPress={() => void press(one)} />
          ))}
      </List>
      {asks ? (
        <Sheet open onClose={() => setAsks(undefined)} title={`Link ${asks.title}`}>
          <Typed one={asks} error={wrong} onDone={(key) => void tried(link(asks.service, key))} />
        </Sheet>
      ) : (
        <StatusText status={wrong && { text: wrong, urgent: true }} />
      )}
    </>
  );
}

const One = ({ one, onPress }: { one: Account; onPress: () => void }) => {
  const { title, account, trouble, may } = one;
  const label = trouble ? "Link again" : account ? "Unlink" : "Link";
  const button = (
    <Button variant="ghost" {...{ onPress }}>
      {label}
    </Button>
  );
  return (
    <ListItem
      title={title}
      description={trouble ?? account ?? "Not linked"}
      value={may && button}
    />
  );
};

function Typed({
  one,
  error,
  onDone,
}: {
  one: Account;
  error: string;
  onDone: (key: string) => void;
}) {
  const [key, setKey] = useState("");
  return (
    <Column>
      {one.help && <Text muted>{one.help}</Text>}
      <TextField label={one.key!} type="password" value={key} onChange={setKey} {...{ error }} />
      <Button onPress={() => onDone(key)}>Link it</Button>
    </Column>
  );
}
