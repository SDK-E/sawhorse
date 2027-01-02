import * as K from "@sdk-e/sawhorse-screens";
import { useState, type ComponentProps, type ReactNode } from "react";
import { AlertDialog } from "../../examples/alert-dialog.tsx";
import { BookingCalendar } from "../../examples/booking-calendar.tsx";
import { Avatar } from "../../examples/avatar.tsx";
import { Board } from "../../examples/board.tsx";
import { ChatScreen, type ChatScreenProps } from "../../examples/chat-screen.tsx";
import { SelectionBar } from "../../examples/selection-bar.tsx";
import { SentenceForm } from "../../examples/sentence-form.tsx";
import { SplitView } from "../../examples/split-view.tsx";
import { Stat } from "../../examples/stat.tsx";
import { Stepper } from "../../examples/stepper.tsx";
import { Switch } from "../../examples/switch.tsx";
import { UndoToast } from "../../examples/undo-toast.tsx";
import { WeekView } from "../../examples/week-view.tsx";
import type { Say } from "./samples.tsx";

const nothing = (): void => undefined;
type Of = (props: { t: Say }) => ReactNode;

const names = ["Kiln Studio", "Orsel House", "North Bakery", "Harbour Clinic"];
const orders = (t: Say) =>
  Array.from({ length: 14 }, (_, at) => ({
    id: `o${at}`,
    title: t(names[at % 4] as string),
    description: t(at < 2 ? "Answer before Friday" : `Sent on ${20 - at} January`),
    value: ["€4,160.00", "€980.00", "€12,400.00", "€75.50"][at % 4] as string,
    urgent: at < 2,
  }));
type Order = ReturnType<typeof orders>[number];

/** The menu and its places. */
const Around = ({ t, at, children }: { t: Say; at: string; children: ReactNode }) => (
  <K.AppShell
    name={t("Workshop")}
    current={`?screen=${at}`}
    items={[
      { label: t("Today"), href: "?screen=page" },
      { label: t("Orders"), count: 2, href: "?screen=list" },
      { label: t("Messages"), href: "?screen=talk" },
      { label: t("Work"), href: "?screen=board" },
    ]}
    user={<Avatar name="Nadia Belkacem" size="small" />}
  >
    {children}
  </K.AppShell>
);

const Lead = ({ t }: { t: Say }) => (
  <K.Column>
    <K.Heading size="display">{t("Two orders wait for your answer.")}</K.Heading>
    <SentenceForm
      pieces={[
        `${t("Showing")} `,
        {
          accessibilityLabel: t("Which"),
          value: "all",
          onChange: nothing,
          options: [
            { value: "all", label: t("all orders") },
            { value: "sent", label: t("sent orders") },
          ],
        },
        ` ${t("of")} `,
        {
          accessibilityLabel: t("Month"),
          value: "1",
          onChange: nothing,
          options: [
            { value: "1", label: t("January") },
            { value: "2", label: t("February") },
          ],
        },
        ".",
      ]}
    />
    <K.Button onPress={nothing}>{t("New order")}</K.Button>
  </K.Column>
);

const line = (order: Order) => <K.ListItem key={order.id} {...order} href="?screen=page" />;

const Groups = ({ t, ...list }: { t: Say } & Partial<ComponentProps<typeof K.List>>) => (
  <K.Column>
    {[true, false].map((urgent) => (
      <div key={String(urgent)}>
        <K.Column gap="xs">
          <K.Text size="small" muted>
            {t(urgent ? "Waits for you" : "Sent")}
          </K.Text>
          <K.List
            label={t(urgent ? "Waits for you" : "Sent")}
            {...list}
            more={urgent ? undefined : { label: t("50 more"), onPress: nothing }}
          >
            {orders(t)
              .filter((order) => order.urgent === urgent)
              .map(line)}
          </K.List>
        </K.Column>
      </div>
    ))}
  </K.Column>
);

const states = (t: Say): Record<string, ComponentProps<typeof K.EmptyState>> => ({
  waits: { title: t("Your orders are coming"), loading: true },
  empty: {
    title: t("No orders yet."),
    description: t("The first one you send stands here."),
    action: { label: t("New order"), onPress: nothing },
  },
  refused: {
    title: t("Only people of the workshop see the orders."),
    action: { label: t("Ask for it"), onPress: nothing },
  },
});
const list = (state = "", over?: (t: Say) => ReactNode): Of =>
  function ListOf({ t }) {
    const [selected, setSelected] = useState<string[]>(["o1"]);
    const instead = states(t)[state];
    const offline = {
      text: t("No network. What you do is kept here."),
      action: { label: t("Try now"), onPress: nothing },
    };
    return (
      <Around t={t} at="list">
        <K.Page wide>
          {state === "offline" && <K.Banner {...offline} />}
          <K.Column gap="lg">
            <Lead t={t} />
            {instead ? (
              <K.EmptyState {...instead} />
            ) : (
              <Groups
                t={t}
                {...(state === "choosing" && { selected, onSelectedChange: setSelected })}
              />
            )}
          </K.Column>
        </K.Page>
        {state === "choosing" && (
          <SelectionBar
            text={`${selected.length} ${t("chosen")}`}
            actions={[
              { label: t("Send again"), onPress: nothing },
              { label: t("Choose none"), onPress: () => setSelected([]) },
            ]}
          />
        )}
        {over?.(t)}
      </Around>
    );
  };

const Aside = ({ t }: { t: Say }) => (
  <K.Column gap="lg">
    <Stat value="€4,160" label={t("arrives on 28 January")} />
    <K.Section title={t("Where it stands")}>
      <Stepper
        label={t("Steps")}
        steps={[
          { text: t("Sent"), date: "12 Jan", status: "done" },
          { text: t("Seen"), date: "12 Jan", status: "done" },
          { text: t("Waits for the payment"), date: "28 Jan", status: "now" },
          { text: t("Last day"), date: "30 Jan", status: "deadline" },
        ]}
      />
    </K.Section>
  </K.Column>
);
const One: Of = ({ t }) => (
  <Around t={t} at="page">
    <K.Page
      back={{ label: t("Orders"), href: "?screen=list" }}
      aside={<Aside t={t} />}
      intro={
        <>
          <K.Heading size="display">{t("Kiln Studio pays on Friday.")}</K.Heading>
          <K.Text size="large" muted>
            {t("You sent the order on 12 January, and it was seen the same day.")}
          </K.Text>
          <K.Row>
            <K.Button onPress={nothing}>{t("Remind them")}</K.Button>
            <K.Button variant="ghost" onPress={nothing}>
              {t("Change it")}
            </K.Button>
          </K.Row>
        </>
      }
    >
      <K.Section title={t("The order")} action={{ label: t("Open the paper"), onPress: nothing }}>
        <K.DescriptionList
          items={[
            [t("Client"), t("Kiln Studio")],
            [t("Address"), t("12 Rue des Lilas, Lille")],
            [
              t("Due"),
              <>
                <s className="s-muted">21 January</s> 28 January
              </>,
            ],
            [t("Days"), "8"],
            [t("Sum"), "€4,160.00"],
          ]}
        />
      </K.Section>
      <K.Section title={t("Last papers")}>
        <K.List label={t("Last papers")}>{orders(t).slice(1, 4).map(line)}</K.List>
      </K.Section>
    </K.Page>
  </Around>
);

const Form: Of = ({ t }) => {
  const [client, setClient] = useState("0");
  const [note, setNote] = useState("");
  const [day, setDay] = useState("2027-01-15");
  const [sum, setSum] = useState<number | null>(416000);
  const [tell, setTell] = useState(true);
  return (
    <Around t={t} at="list">
      <K.Page back={{ label: t("Orders"), href: "?screen=list" }}>
        <K.Column gap="lg">
          <K.Heading size="display">{t("A new order.")}</K.Heading>
          <K.Column>
            <K.Select
              label={t("For")}
              value={client}
              onChange={setClient}
              options={names.slice(0, 3).map((name, at) => ({ value: String(at), label: t(name) }))}
            />
            <K.TextField
              label={t("What")}
              value={note}
              onChange={setNote}
              multiline
              error={t("Say in a few words what it is for.")}
            />
            <K.DatePicker label={t("Due")} value={day} onChange={setDay} />
            <K.NumberField label={t("Sum")} value={sum} currency="EUR" onChange={setSum} />
            <Switch label={t("Remind them when it is late")} value={tell} onChange={setTell} />
          </K.Column>
          <K.Button onPress={nothing}>{t("Send it")}</K.Button>
        </K.Column>
      </K.Page>
    </Around>
  );
};

const face = <Avatar name="Nadia" size="small" />;
const said = (t: Say): ChatScreenProps["messages"] => [
  {
    id: "1",
    day: t("Monday"),
    text: t("Good morning. Can you be there at nine?"),
    who: "Nadia",
    when: "10:42",
    leading: face,
  },
  { id: "2", text: t("Yes, I will."), who: t("You"), when: "10:44", fromMe: true },
  {
    id: "3",
    day: t("Today"),
    text: t("The keys are at the bakery next door, ask for Olga."),
    who: "Nadia",
    when: "9:02",
    leading: face,
  },
  {
    id: "4",
    text: t("Found them, thank you."),
    who: t("You"),
    when: "9:10",
    fromMe: true,
    status: t("Seen"),
  },
];
function Talk({ t }: { t: Say }) {
  const [text, setText] = useState("");
  const [messages, setMessages] = useState(said(t));
  return (
    <ChatScreen
      label={t("Messages with Nadia")}
      header="Nadia Belkacem"
      messages={messages}
      typing={t("Nadia writes")}
      more={{ label: t("Older messages"), onPress: nothing }}
    >
      <K.ChatInput
        label={t("Write to Nadia")}
        value={text}
        onChange={setText}
        onSend={() => {
          const id = String(messages.length + 1);
          setMessages([...messages, { id, text, who: t("You"), when: "9:12", fromMe: true }]);
          setText("");
        }}
        actions={[{ label: t("Add a file"), onPress: nothing }]}
      />
    </ChatScreen>
  );
}

const Work: Of = ({ t }) => {
  const [at, setAt] = useState<Record<string, string>>({ o0: "1", o1: "1", o2: "0", o3: "2" });
  return (
    <Around t={t} at="board">
      <K.Page wide>
        <K.Column gap="lg">
          <K.Heading size="display">{t("Two things are in your hands.")}</K.Heading>
          <Board
            columns={["Next", "Now", "Done", "Sent"].map((label, place) => ({
              id: String(place),
              label: t(label),
              cards: orders(t).filter(({ id }) => at[id] === String(place)),
            }))}
            onOpen={nothing}
            onMove={(id, column) => setAt({ ...at, [id]: column })}
          />
        </K.Column>
      </K.Page>
    </Around>
  );
};

const open = ["09:00-19:00"];
const room = (title: string, ...booked: [day: string, from: string, to: string, whose?: string][]) => ({
  id: title,
  title,
  booked: booked.map(([day, from, to, whose]) => ({
    from: `2027-01-${day}T${from}:00Z`,
    to: `2027-01-${day}T${to}:00Z`,
    title: whose ?? "Taken",
    ...(whose && { id: `${title}${day}`, mine: true }),
  })),
});
/** Three rooms, with the hours that can be booked. */
const Booking: Of = ({ t }) => {
  const [day, setDay] = useState("2027-01-13");
  const [said, setSaid] = useState("");
  return (
    <Around t={t} at="board">
      <K.Page wide title={t("Practice rooms")}>
        <BookingCalendar
          day={day}
          onDay={setDay}
          now="2027-01-12T11:20:00Z"
          hours={{ week: { 1: open, 2: open, 3: open, 4: open, 5: open, 6: ["10:00-13:00"] }, zone: "UTC" }}
          places={[
            room("Do", ["13", "10:00", "12:00"], ["14", "09:00", "10:30", t("Violin")]),
            room("Mi", ["12", "14:00", "16:00"], ["13", "15:00", "17:00", t("Piano")]),
            room("Sol", ["15", "09:00", "19:00"]),
          ]}
          onFree={({ place, from, until }) => setSaid(`${place} ${from} ${until}`)}
          onBooked={setSaid}
        />
        <output>{said}</output>
      </K.Page>
    </Around>
  );
};

const Week: Of = ({ t }) => (
  <Around t={t} at="board">
    <K.Page wide>
      <K.Column gap="lg">
        <K.Heading size="display">{t("Your week has two free mornings.")}</K.Heading>
        <WeekView
          from={9}
          to={17}
          now={12}
          onOpen={nothing}
          days={[
            { id: "1", label: t("Mon 11"), entries: [] },
            {
              id: "2",
              label: t("Tue 12"),
              today: true,
              entries: [{ id: "a", title: t("Kiln"), from: 10, to: 12 }],
            },
            {
              id: "3",
              label: t("Wed 13"),
              entries: [{ id: "b", title: t("Papers"), from: 12, to: 15 }],
            },
            { id: "4", label: t("Thu 14"), entries: [] },
            {
              id: "5",
              label: t("Fri 15"),
              entries: [{ id: "c", title: t("Orsel"), from: 9, to: 10 }],
            },
          ]}
        />
      </K.Column>
    </K.Page>
  </Around>
);

const Halves: Of = ({ t }) => {
  const [open, setOpen] = useState<string>();
  return (
    <Around t={t} at="talk">
      <SplitView
        list={
          <K.Page title={t("Messages")}>
            <K.List label={t("People")}>
              {orders(t)
                .slice(0, 8)
                .map(({ id, title, description, urgent }) => (
                  <K.ListItem
                    key={id}
                    {...{ id, title, description, unread: urgent }}
                    leading={<Avatar name={title} />}
                    onPress={() => setOpen(id)}
                  />
                ))}
            </K.List>
          </K.Page>
        }
        detail={open && <Talk t={t} />}
        empty={
          <K.Page>
            <K.Text muted>{t("Open one to read it.")}</K.Text>
          </K.Page>
        }
        back={{ label: t("Messages"), onPress: () => setOpen(undefined) }}
      />
    </Around>
  );
};

function Sheet({ t }: { t: Say }) {
  const [open, setOpen] = useState(true);
  const [who, setWho] = useState("k");
  return (
    <K.Sheet
      open={open}
      onClose={() => setOpen(false)}
      title={t("Give it to somebody else")}
      description={t("They see all of it, and you still do.")}
    >
      <K.Column>
        <K.Select
          label={t("To")}
          value={who}
          onChange={setWho}
          options={[
            { value: "k", label: "Karim" },
            { value: "o", label: "Olga" },
            { value: "l", label: t("Whoever is free") },
          ]}
        />
        <K.Button onPress={() => setOpen(false)}>{t("Give it")}</K.Button>
      </K.Column>
    </K.Sheet>
  );
}
function Serious({ t }: { t: Say }) {
  const [open, setOpen] = useState(true);
  const close = (): void => setOpen(false);
  return (
    <AlertDialog
      open={open}
      onClose={close}
      title={t("Pay the order")}
      subject="€12,400"
      text={t("goes to Orsel House")}
      description={t("You can stop it until 18:00.")}
      confirm={{ label: t("Pay it"), onPress: close }}
      cancel={{ label: t("Not now"), onPress: close }}
    />
  );
}

export const screens: Record<string, Of> = {
  list: list(),
  "list-waits": list("waits"),
  "list-empty": list("empty"),
  "list-refused": list("refused"),
  "list-offline": list("offline"),
  "list-choosing": list("choosing"),
  page: One,
  form: Form,
  talk: ({ t }) => (
    <Around t={t} at="talk">
      <Talk t={t} />
    </Around>
  ),
  board: Work,
  week: Week,
  booking: Booking,
  split: Halves,
  sheet: list("", (t) => <Sheet t={t} />),
  undo: list("", (t) => (
    <UndoToast
      text={t("The order is sent.")}
      label={t("Take it back")}
      onUndo={nothing}
      onDismiss={nothing}
      seconds={60}
    />
  )),
  serious: list("", (t) => <Serious t={t} />),
};
