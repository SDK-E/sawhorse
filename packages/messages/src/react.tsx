import { Button, Checkbox, Column, EmptyState, List, ListItem } from "@sdk-e/sawhorse-screens";
import { Section, Text } from "@sdk-e/sawhorse-screens";
import {
  ActionForm,
  Approval,
  ask,
  useList,
  useSay,
  VisitContext,
  type ApprovalProps,
} from "@sdk-e/sawhorse-screens/live";
import { useCallback, useContext, useEffect, useState } from "react";
import type { address, choice, notification } from "./models.ts";

/** A page knows a model by its name. */
const TOLD = { name: "notification" } as typeof notification;
const ADDRESS = { name: "notification-address" } as typeof address;
const CHOICE = { name: "notification-choice" } as typeof choice;
const press = async (name: string, input = {}) =>
  (await ask<{ output: string }>(`/api/actions/${name}`, input)).output;

/** How many are unread: `items={[{ label: "Inbox", href: "/inbox", count: useUnread() }]}`. */
export const useUnread = (): number => useList(TOLD, { where: { read: false } }).rows.length;

const open = async (id: string, url: string | undefined): Promise<void> => {
  await press("read-notifications", { ids: [id] });
  if (url) location.assign(url);
};
/** All this person was told, the newest first. */
export function Inbox(props: { title?: string }) {
  const say = useSay();
  const { language } = useContext(VisitContext);
  const { title = say("Notifications") } = props;
  const { rows, loading, more } = useList(TOLD);
  const action = { label: say("All read"), onPress: () => void press("read-notifications") };
  return (
    <Section title={title} {...(rows.some((one) => !one.read) && { action })}>
      <List
        {...{ label: title, more }}
        empty={<EmptyState title={say("Nothing here yet")} loading={loading} />}
      >
        {rows.map(({ id, title: says, text = "", created, question, url, read }) => (
          <ListItem
            key={id}
            {...{ id, title: says, description: text, unread: !read }}
            date={new Date(created).toLocaleString(language)}
            onPress={() => void open(id, question ? `/api/messages/${id}` : url)}
          />
        ))}
      </List>
    </Section>
  );
}

/** Everything that waits for this person's yes, also as somebody with a role. Nothing is drawn while nothing waits. */
export function Waiting(props: { title?: string }) {
  const say = useSay();
  const { title = say("Waits for your yes") } = props;
  const { rows } = useList(TOLD);
  const [all, setAll] = useState<ApprovalProps["question"][]>([]);
  const load = useCallback(async () => {
    await ask<typeof all>("/api/calls?waiting").then(setAll, () => {}); // the next message tries again
  }, []);
  useEffect(() => void load(), [rows, load]);
  if (all.length === 0) return null;
  const each = all.map((question) => (
    <Approval key={question.id} question={question} onAnswer={load} />
  ));
  return (
    <Section title={title}>
      <Column gap="lg">{each}</Column>
    </Section>
  );
}

/** Lets this browser take messages while no page is open. */
async function takePush(): Promise<string> {
  const { key } = await ask<{ key: string }>("/api/messages/push");
  const at = await navigator.serviceWorker.register("/api/messages/worker.js");
  const fresh = at.installing ?? at.waiting;
  while (!at.active)
    await new Promise((done) => fresh?.addEventListener("statechange", done, { once: true }));
  const how = { userVisibleOnly: true, applicationServerKey: key };
  const browser = (await at.pushManager.subscribe(how)).toJSON();
  return press("connect-notifications", { channel: "push", browser });
}

const connect = async (channel: string, says: string): Promise<string> =>
  channel === "push" ? takePush() : says + (await press("connect-notifications", { channel }));

const time = (name: string, label: string) => ({ name, label, type: "text", optional: true });
const quietIn = (say: (text: string) => string) => ({
  name: "choose-notifications",
  title: say("Save"),
  fields: [time("quietFrom", say("Quiet from, like 22:00")), time("quietTo", say("Quiet until"))],
});

export interface NotificationSettingsProps {
  title?: string;
  /** What a person can turn off, by the `kind` it is told with: `{ "late-tool": "Tools that are late" }`. */
  kinds?: Readonly<Record<string, string>>;
  /** The chats of the project: `{ slack: "Slack" }`. */
  chats?: Readonly<Record<string, string>>;
}

/** Where a person is told things, what, and when it has to be quiet. */
export function NotificationSettings(props: NotificationSettingsProps) {
  const say = useSay();
  const { title = say("How you are told"), kinds = {}, chats = {} } = props;
  const [wish] = useList(CHOICE, { limit: 1 }).rows;
  const { rows } = useList(ADDRESS);
  const [said, setSaid] = useState("");
  const attempt = (work: Promise<string>) =>
    void work.then(setSaid, (error: Error) => setSaid(error.message));
  const off = new Set(wish?.off);
  const turn = (kind: string, on: boolean) => {
    off[on ? "delete" : "add"](kind);
    attempt(press("choose-notifications", { off: [...off] }));
  };
  const forget = async (those: typeof rows) =>
    String(await Promise.all(those.map(({ id }) => press("forget-notification-address", { id }))));
  const ways = { ...("PushManager" in globalThis && { push: say("this browser") }), ...chats };
  const buttons = Object.entries(ways).map(([channel, name]) => {
    const those = rows.filter((one) => one.channel === channel);
    const isOn = those[0] && (channel !== "push" || Notification.permission === "granted");
    const label = say(isOn ? `Not in ${name} any more` : `Tell me in ${name}`);
    const go = () =>
      attempt(isOn ? forget(those) : connect(channel, say(`Send this to us in ${name}: `)));
    return <Button key={channel} variant="ghost" onPress={go} children={label} />;
  });
  const { timeZone } = Intl.DateTimeFormat().resolvedOptions();
  const { quietFrom, quietTo } = wish ?? {};
  return (
    <Section title={title}>
      <Column>
        {buttons}
        {said && <Text strong>{said}</Text>}
        {Object.entries({ ...kinds, mail: say("Mails") }).map(([kind, label]) => {
          const how = { label, value: !off.has(kind) };
          return <Checkbox key={kind} {...how} onChange={(on) => turn(kind, on)} />;
        })}
        <ActionForm
          key={wish?.id}
          action={quietIn(say)}
          values={{ quietFrom, quietTo, timeZone }}
        />
      </Column>
    </Section>
  );
}
