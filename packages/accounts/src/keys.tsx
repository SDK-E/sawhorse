import {
  Button,
  List,
  ListItem,
  Select,
  Sheet,
  Text,
  TextField,
  useAsk,
  useSay,
} from "sawhorse/react";
import { useState } from "react";
import { account, FormSheet, More, AccountPage, useActions, useData } from "./own.tsx";

type Key = {
  id: string;
  name: string;
  start: string | null;
  metadata: { actions?: string[] } | null;
};
type Offers = { paths: Record<string, Record<string, { operationId?: string; summary: string }>> };

/** The page /account/keys: what other programs may do in the person's name. */
export const Keys = () => (
  <AccountPage title="Keys for programs" path="/account/keys" needs="apiKeys">
    {(_, { place }) => <All place={place} />}
  </AccountPage>
);

function All({ place }: { place: string | undefined }) {
  const say = useSay();
  const [said, load] = useData<{ apiKeys: Key[] }>("api-key/list");
  const { sure, shown } = useActions(load);
  const [adding, setAdding] = useState(false);
  const { paths = {} } = useAsk<Offers>("/api/openapi.json") ?? {};
  const actions = Object.values(paths)
    .flatMap((ways) => Object.values(ways))
    .flatMap(({ operationId: value, summary }) => (value ? [{ value, label: say(summary) }] : []));
  const remove = (keyId: string) =>
    sure({
      title: "Remove this key?",
      says: "The program that uses it can do nothing here from then on.",
      confirm: "Remove",
      does: () => account("api-key/delete", { keyId }),
    });
  return (
    <>
      {shown}
      <Text>
        {say("A key lets another program do in your name what you choose, and nothing else.")}
      </Text>
      <List label={say("Keys for programs")}>
        {(said?.apiKeys ?? []).map(({ id, name, start, metadata }) => (
          <ListItem
            key={id}
            title={name}
            description={(metadata?.actions ?? [])
              .map((one) => actions.find(({ value }) => value === one)?.label ?? one)
              .join(", ")}
            value={start && `${start}…`}
            menu={<More does={{ Remove: () => remove(id) }} />}
          />
        ))}
      </List>
      <Button onPress={() => setAdding(true)}>{say("New key")}</Button>
      {adding && (
        <NewKey {...{ actions, place }} onClose={() => void load().then(() => setAdding(false))} />
      )}
    </>
  );
}

interface NewKeyProps {
  actions: { value: string; label: string }[];
  place: string | undefined;
  onClose: () => void;
}
function NewKey({ actions, place, onClose }: NewKeyProps) {
  const say = useSay();
  const [name, setName] = useState("");
  const [chosen, setChosen] = useState<string[]>([]);
  const [key, setKey] = useState("");
  const make = async () => {
    const metadata = { actions: chosen, ...(place && { organization: place }) };
    setKey((await account<{ key: string }>("api-key/create", { name, metadata })).key);
  };
  if (key)
    return (
      <Sheet open keepOpen title={name} onClose={onClose}>
        <TextField
          label={say("The key")}
          value={key}
          onChange={() => {}}
          status={say("Copy it now. It isn't shown again.")}
        />
      </Sheet>
    );
  return (
    <FormSheet
      title="New key"
      submit="Make the key"
      work={make}
      onDone={() => {}}
      onClose={onClose}
    >
      <TextField label={say("Which program is it for?")} value={name} onChange={setName} />
      <Select
        multiple
        label={say("What it may do")}
        options={actions}
        value={chosen}
        onChange={setChosen}
      />
    </FormSheet>
  );
}
