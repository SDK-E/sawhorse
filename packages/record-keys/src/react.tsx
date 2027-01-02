import { useEffect, useState, type FormEvent } from "react";
import { ask, Button, Column, ConfirmButtons, List, ListItem, Menu } from "sawhorse/react";
import { Section, Sheet, Text, TextField, useRegion, useSay } from "sawhorse/react";
import type { RecordKey } from "./make.ts";

export interface KeysProps {
  /** The model, with `keys` in it. */
  of: { name: string };
  id: string;
  title?: string;
  /** What to call who made a key: `(by) => names[by]`. */
  who?: (by: string) => string | undefined;
}

/** The keys of a record: who made them, when each was last used and for what, with buttons to make, stop and end one. Whoever doesn't look after them sees nothing. */
export function Keys({ of: { name: model }, id, title = "Keys", who }: KeysProps) {
  const say = useSay();
  const aboutOf = useAbout();
  const at = `/api/record-keys/${model}/${id}`;
  const [keys, setKeys] = useState<RecordKey[]>();
  const [open, setOpen] = useState<"new" | RecordKey>();
  const load = () => ask<RecordKey[]>(at).then(setKeys, () => {});
  useEffect(() => void load(), [at]);
  const close = () => void load().then(() => setOpen(undefined));
  const change = (key: RecordKey, what: string) => () =>
    void ask(at, { key: key.id, do: what }).then(close, close);
  const menuOf = (key: RecordKey) => [
    key.stopped
      ? { label: say("Let it go on"), onPress: change(key, "go") }
      : { label: say("Stop it"), onPress: change(key, "stop") },
    { label: say("End it"), onPress: () => setOpen(key) },
  ];
  return (
    keys && (
      <Section title={say(title)} action={{ label: say("New key"), onPress: () => setOpen("new") }}>
        <List label={say(title)} empty={say("No key yet. With one, a device can call by itself.")}>
          {keys.map((key) => (
            <ListItem
              key={key.id}
              title={key.name}
              description={[...aboutOf(key), who?.(key.by ?? "")].filter(Boolean).join(" · ")}
              value={`${key.start}…`}
              menu={!isOver(key) && <Menu accessibilityLabel={say("More")} items={menuOf(key)} />}
            />
          ))}
        </List>
        {open === "new" && <NewKey at={at} onClose={close} />}
        {typeof open === "object" && <End onEnd={change(open, "end")} onClose={close} />}
      </Section>
    )
  );
}
const isOver = ({ ended, until }: RecordKey): boolean =>
  Boolean(ended) || (until !== null && new Date(until) < new Date());

/** What a line says of a key, with moments as where the reader lives. */
function useAbout() {
  const say = useSay();
  const region = useRegion();
  const line = (word: string, at: string | null) =>
    at &&
    `${say(word)}: ${new Date(at).toLocaleString(region, { dateStyle: "medium", timeStyle: "short" })}`;
  return (key: RecordKey) => {
    const { ended, until, stopped, used, made, last } = key;
    return [
      isOver(key) ? line("Ended", ended ?? until) : line("Stopped", stopped),
      ...(used ? [line("Last used", used)] : [say("Never used"), line("Made", made)]),
      last &&
        (last.trouble ? `${say("Refused")}: ${last.trouble}` : last.name.replaceAll("-", " ")),
    ];
  };
}

function End({ onEnd, onClose }: { onEnd: () => void; onClose: () => void }) {
  const say = useSay();
  return (
    <Sheet open title={say("End this key?")} onClose={onClose}>
      <Column>
        <Text>{say("What uses it can do nothing here from then on. It can't come back.")}</Text>
        <ConfirmButtons
          confirm={{ label: say("End it"), onPress: onEnd }}
          cancel={{ label: say("Cancel"), onPress: onClose }}
        />
      </Column>
    </Sheet>
  );
}

/** Asks where it will be used, and shows it this once. */
function NewKey({ at, onClose }: { at: string; onClose: () => void }) {
  const say = useSay();
  const [name, setName] = useState("");
  const [key, setKey] = useState("");
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  const [loading, setLoading] = useState(false);
  const make = (event: FormEvent) => {
    event.preventDefault();
    setLoading(true);
    void ask<{ key: string }>(at, { name })
      .then((made) => setKey(made.key))
      .catch(({ message }: Error) => setError(message))
      .finally(() => setLoading(false));
  };
  const copy = () => navigator.clipboard.writeText(key).then(() => setCopied(true));
  const once = say(copied ? "Copied. It isn't shown again." : "Copy it now. It isn't shown again.");
  return (
    <Sheet open keepOpen={key !== ""} title={key ? name : say("New key")} onClose={onClose}>
      {key ? (
        <Column>
          <TextField label={say("The key")} value={key} onChange={() => {}} status={once} />
          <Button onPress={() => void copy()}>{say("Copy")}</Button>
        </Column>
      ) : (
        <form onSubmit={make}>
          <Column>
            <TextField
              label={say("Where will it be used?")}
              {...{ value: name, onChange: setName, error, required: true }}
            />
            <Button type="submit" {...{ loading }}>
              {say("Make the key")}
            </Button>
          </Column>
        </form>
      )}
    </Sheet>
  );
}
