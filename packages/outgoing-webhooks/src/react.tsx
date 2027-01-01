import { useState } from "react";
import { webhookDelivery, webhookEndpoint } from "../browser.js";
import { Button, Column, EmptyState, List, ListItem, Menu, Section } from "sawhorse/react";
import { StatusText, Text, useAsk, useList, useSay, useUser, useWriter } from "sawhorse/react";
import { act, AddressForm, Remove, Secret, type Endpoint, type Events } from "./sheets.tsx";

/** What is open on top of the page, and for which address. */
type Open = { what: "form" | "secret" | "remove"; of?: Endpoint };
/** Does something, and says how it went. */
type Doing = (work: Promise<unknown>, done?: string) => void;

/** The addresses of this person, and what was told to them lately. `/webhooks` shows it already; this is for a page of your own. */
export function Webhooks() {
  const say = useSay();
  const events = useAsk<Events>("/api/outgoing-webhooks") ?? [];
  const { rows, loading } = useList(webhookEndpoint, { order: "created" });
  const [open, setOpen] = useState<Open>();
  const [said, setSaid] = useState<{ text: string; urgent?: boolean }>();
  const close = () => setOpen(undefined);
  const doing: Doing = (work, done) =>
    void work.then(
      () => setSaid(done ? { text: say(done) } : undefined),
      (caught: Error) => setSaid({ text: caught.message, urgent: true }),
    );
  if (useUser() === null) return <EmptyState title={say("Sign in first.")} />;
  const all = rows as unknown as Endpoint[];
  return (
    <Column>
      <Text muted>{say("Tell another program what happens here, the moment it happens.")}</Text>
      <List
        label={say("Addresses")}
        empty={<EmptyState title={say("No address yet")} {...{ loading }} />}
      >
        {all.map((of) => (
          <Address
            key={of.id}
            {...{ of, events, doing }}
            onOpen={(what) => setOpen({ what, of })}
          />
        ))}
      </List>
      <StatusText status={said} />
      <Button onPress={() => setOpen({ what: "form" })}>{say("New address")}</Button>
      {all.length > 0 && <Lately {...{ all, doing }} />}
      {open?.what === "form" && (
        <AddressForm
          {...{ events }}
          of={open.of}
          onClose={close}
          onMade={(of) => setOpen({ what: "secret", of })}
        />
      )}
      {open?.what === "secret" && <Secret of={open.of!} onClose={close} />}
      {open?.what === "remove" && <Remove of={open.of!} onClose={close} />}
    </Column>
  );
}

const OFF: Record<string, string> = {
  "by hand": "Turned off",
  gone: "Turned off: the address said that it is gone",
  failing: "Turned off: nothing arrived for three days",
};
interface AddressProps {
  of: Endpoint;
  events: Events;
  doing: Doing;
  onOpen: (what: Open["what"]) => void;
}
function Address({ of, events, doing, onOpen }: AddressProps) {
  const say = useSay();
  const { id, url, note, off, failing } = of;
  const heard = of.events.map((name) =>
    say(events.find((one) => one.name === name)?.title ?? name),
  );
  const trouble = off ? OFF[off] : failing && "The last one didn't arrive. It is tried again";
  const turn = () => doing(act("webhook-save", { id, off: !off }));
  const test = () =>
    doing(act("webhook-send", { endpoint: id }), "Sent. Below you see whether it arrived.");
  return (
    <ListItem
      title={note || url}
      description={trouble ? say(trouble) : heard.join(", ")}
      urgent={Boolean(trouble) && off !== "by hand"}
      menu={
        <Menu
          accessibilityLabel={`${say("More")}: ${note || url}`}
          items={[
            { label: say("Change"), onPress: () => onOpen("form") },
            ...(off ? [] : [{ label: say("Send a test"), onPress: test }]),
            { label: say("Show the secret"), onPress: () => onOpen("secret") },
            { label: say(off ? "Turn on" : "Turn off"), onPress: turn },
            { label: say("Remove"), danger: true, onPress: () => onOpen("remove") },
          ]}
        />
      }
    />
  );
}

const WENT = { waiting: "On its way", arrived: "Arrived", failed: "Didn't arrive" };
/** What was told to them, the newest first, and a button for what never arrived. */
function Lately({ all, doing }: { all: Endpoint[]; doing: Doing }) {
  const say = useSay();
  const write = useWriter();
  const { rows, loading, more } = useList(webhookDelivery, { order: "-created", limit: 20 });
  const nameOf = (id: string) => {
    const one = all.find((endpoint) => endpoint.id === id);
    return one?.note || one?.url || "";
  };
  return (
    <Section title={say("Told lately")}>
      <List
        label={say("Told lately")}
        empty={<EmptyState title={say("Nothing yet")} {...{ loading }} />}
      >
        {rows.map(({ id, event, endpoint, status, answer, created, next }) => (
          <ListItem
            key={id}
            title={event}
            description={nameOf(endpoint)}
            date={write(created)}
            status={{
              text: [say(WENT[status]), answer, next && `${say("next try")} ${write(next)}`]
                .filter(Boolean)
                .join(" · "),
              urgent: status === "failed",
            }}
            value={
              status === "failed" && (
                <Button
                  variant="ghost"
                  onPress={() => doing(act("webhook-send", { delivery: id }), "Sent once more.")}
                >
                  {say("Send again")}
                </Button>
              )
            }
          />
        ))}
      </List>
      {more && (
        <Button variant="ghost" onPress={more}>
          {say("Show more")}
        </Button>
      )}
    </Section>
  );
}
