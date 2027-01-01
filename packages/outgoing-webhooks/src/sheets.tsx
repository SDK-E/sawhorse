import { useEffect, useState, type FormEvent } from "react";
import { ask, Button, Column, ConfirmButtons, Select, Sheet } from "sawhorse/react";
import { Text, TextField, useSay } from "sawhorse/react";

/** What can be heard here. */
export type Events = readonly { name: string; title: string }[];
export interface Endpoint {
  id: string;
  url: string;
  events: string[];
  note?: string | null;
  off?: string | null;
  failing?: string | null;
}
/** Presses an action and gives what it gave: the server answers with the whole call. */
export const act = async <T,>(name: string, input: object): Promise<T> =>
  (await ask<{ output: T }>(`/api/actions/${name}`, input)).output;

/** One press that takes a moment, and what it says when it goes wrong. */
function useWork() {
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const work = async (what: () => Promise<unknown>) => {
    setLoading(true);
    setError("");
    await what().catch((caught: Error) => setError(caught.message));
    setLoading(false);
  };
  return { work, error, loading };
}

interface AddressFormProps {
  /** The one that is changed. Left out: a new one. */
  of?: Endpoint | undefined;
  events: Events;
  onClose: () => void;
  onMade: (made: Endpoint) => void;
}
export function AddressForm({ of, events, onClose, onMade }: AddressFormProps) {
  const say = useSay();
  const [url, setUrl] = useState(of?.url ?? "");
  const [note, setNote] = useState(of?.note ?? "");
  const [heard, setHeard] = useState<string[]>(of?.events ?? []);
  const { work, error, loading } = useWork();
  const save = async () => {
    const given = { url, events: heard, ...((note || of?.note) && { note }) };
    const id = await act<string>("webhook-save", { ...given, ...(of && { id: of.id }) });
    if (of) onClose();
    else onMade({ id, ...given });
  };
  const send = (event: FormEvent) => {
    event.preventDefault();
    void work(save);
  };
  return (
    <Sheet open keepOpen title={say(of ? "Change the address" : "New address")} {...{ onClose }}>
      <form onSubmit={send}>
        <Column>
          <TextField
            label={say("Address")}
            type="url"
            placeholder="https://"
            value={url}
            onChange={setUrl}
            {...{ error }}
          />
          <Select
            multiple
            label={say("What it hears")}
            options={events.map(({ name, title }) => ({ value: name, label: say(title) }))}
            value={heard}
            onChange={setHeard}
          />
          <TextField label={say("What is it for?")} value={note} onChange={setNote} />
          <Button type="submit" {...{ loading }}>
            {say("Save")}
          </Button>
        </Column>
      </form>
    </Sheet>
  );
}

interface OneProps {
  of: Endpoint;
  onClose: () => void;
}
/** What the other program needs to know that it is really us. */
export function Secret({ of: { id }, onClose }: OneProps) {
  const say = useSay();
  const [secret, setSecret] = useState("");
  const [copied, setCopied] = useState(false);
  const { work, error, loading } = useWork();
  const copy = () => navigator.clipboard.writeText(secret).then(() => setCopied(true));
  const load = async (renew: boolean) => {
    setSecret((await act<{ secret: string }>("webhook-secret", { id, renew })).secret);
    setCopied(false);
  };
  useEffect(() => void work(() => load(false)), [id]);
  return (
    <Sheet open title={say("The secret")} {...{ onClose }}>
      <Column>
        <Text>
          {say("Put it into the other program. With it, it can tell that a message is from here.")}
        </Text>
        <TextField label={say("The secret")} value={secret} onChange={() => {}} {...{ error }} />
        {secret && (
          <Button onPress={() => void work(copy)}>{say(copied ? "Copied" : "Copy")}</Button>
        )}
        <Button variant="ghost" {...{ loading }} onPress={() => void work(() => load(true))}>
          {say("Make a new one")}
        </Button>
        <Text muted>{say("The old one goes on working for a day.")}</Text>
      </Column>
    </Sheet>
  );
}

export function Remove({ of: { id, url }, onClose }: OneProps) {
  const say = useSay();
  const { work, error, loading } = useWork();
  const remove = () => work(() => act("webhook-remove", { id }).then(onClose));
  return (
    <Sheet open title={say("Remove this address?")} description={url} {...{ onClose }}>
      <Column>
        <Text>{say("Nothing is sent there any more, and what was sent is forgotten.")}</Text>
        <ConfirmButtons
          confirm={{ label: say("Remove"), loading, onPress: () => void remove() }}
          cancel={{ label: say("Cancel"), onPress: onClose }}
          status={error ? { text: error, urgent: true } : undefined}
        />
      </Column>
    </Sheet>
  );
}
