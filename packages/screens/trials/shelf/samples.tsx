import * as K from "@sdk-e/sawhorse-screens";
import { DarkModePicker } from "@sdk-e/sawhorse-screens/live";
import { useState, type ReactNode } from "react";
import { AiContent } from "../../examples/ai-content.tsx";
import { AvatarGroup } from "../../examples/avatar.tsx";
import { BarChart, Shares } from "../../examples/bar-chart.tsx";
import { DateRangePicker } from "../../examples/date-range-picker.tsx";
import { DiffView, TextDiff } from "../../examples/diff-view.tsx";
import { DocumentView } from "../../examples/document-view.tsx";
import { FileUpload } from "../../examples/file-upload.tsx";
import { HoldButton } from "../../examples/hold-button.tsx";
import { Image } from "../../examples/image.tsx";
import { InfoPopover } from "../../examples/info-popover.tsx";
import { PermissionCard, type Permission } from "../../examples/permission-card.tsx";
import { SegmentedProgress } from "../../examples/segmented-progress.tsx";
import { Stat } from "../../examples/stat.tsx";
import { Stepper } from "../../examples/stepper.tsx";
import { TileSelect } from "../../examples/tile-select.tsx";
import { TimeField } from "../../examples/time-field.tsx";
import { TimelineSlider } from "../../examples/timeline-slider.tsx";
import { RollingValue } from "../../examples/transition.tsx";

/** Changes the sample words: into another script. */
export type Say = (text: string) => string;
type Sample = (t: Say) => ReactNode;
const nothing = (): void => undefined;

interface KeepsProps<T> {
  start: T;
  children: (value: T, set: (value: T) => void) => ReactNode;
}
/** Lets a sample keep what one does with it. */
function Keeps<T>({ start, children }: KeepsProps<T>) {
  const [value, set] = useState(start);
  return children(value, set);
}

const days = ["Mon", "Tue", "Wed", "Thu", "Fri"].map((label, at) => ({
  id: label,
  label,
  value: [3, 7, 5, null, 8][at] ?? null,
  text: ["3 h", "7 h", "5 h", "Not known", "8 h"][at] ?? "",
  later: at === 4,
}));
const countries =
  "Austria Belgium Chile France Ghana India Italy Kenya Mexico Norway Peru Spain Togo".split(" ");

const words: Record<string, Sample> = {
  "heading/display": (t) => (
    <K.Heading size="display">{t("Two clients wait for you today")}</K.Heading>
  ),
  "text/sizes": (t) => (
    <K.Column gap="xs">
      <K.Heading>{t("Invoice for Kiln Studio")}</K.Heading>
      <K.Text size="large">{t("Eight days of work in January.")}</K.Text>
      <K.Text>{t("You sent it on 12 January, and it was seen the same day.")}</K.Text>
      <K.Text muted>{t("Quiet words beside it.")}</K.Text>
      <p>
        <a href="#more">{t("A link looks like a link")}</a>
      </p>
    </K.Column>
  ),
  stat: (t) => (
    <Keeps start={4160}>
      {(value, set) => (
        <K.Column gap="sm">
          <Stat value={`€${value}`} label={t("arrives on 28 January")} />
          <K.Button variant="ghost" onPress={() => set(value + 980)}>
            {t("One more")}
          </K.Button>
        </K.Column>
      )}
    </Keeps>
  ),
  "button/states": (t) => (
    <K.Column>
      <K.Row>
        <K.Button onPress={nothing}>{t("Send the invoice")}</K.Button>
        <K.Button variant="ghost" onPress={nothing}>
          {t("Save it for later")}
        </K.Button>
      </K.Row>
      <K.Button loading>{t("Sending")}</K.Button>
      <K.Button
        status={{
          text: t("The address of the client is missing."),
          action: { label: t("Add it"), onPress: nothing },
        }}
      >
        {t("Send the invoice")}
      </K.Button>
    </K.Column>
  ),
  confirm: (t) => (
    <K.ConfirmButtons
      confirm={{ label: t("Take it"), onPress: nothing }}
      cancel={{ label: t("Leave it"), onPress: nothing }}
      status={t("Karim said yes, one more has to.")}
    />
  ),
  menu: (t) => (
    <K.Menu
      label={t("More")}
      accessibilityLabel={t("More for this invoice")}
      items={[
        { label: t("Copy it"), description: t("With its lines") },
        { label: t("Print it") },
        { label: t("Delete it for good"), danger: true },
      ]}
    />
  ),
  hold: (t) => (
    <HoldButton onHeld={nothing} onAsk={nothing}>
      {t("Hold to pay €4,160")}
    </HoldButton>
  ),
};

const shown: Record<string, Sample> = {
  list: (t) => (
    <K.List label={t("Clients")}>
      <K.ListItem
        title={t("Kiln Studio")}
        description={t("Paid on 12 January")}
        value="€4,160.00"
        date={t("12 Jan")}
        onPress={nothing}
      />
      <K.ListItem
        title={t("North Bakery")}
        description={t("Invoice 41")}
        value="€75.50"
        unread
        status={{ text: t("Being sent"), loading: true }}
        menu={<K.Menu accessibilityLabel={t("More")} items={[{ label: t("Copy it") }]} />}
      />
    </K.List>
  ),
  facts: (t) => (
    <K.DescriptionList
      items={[
        [t("Client"), t("Kiln Studio")],
        { label: t("Address"), value: t("Not known yet"), status: t("Asked on Monday.") },
      ]}
    />
  ),
  table: (t) => (
        <K.Table
          label={t("By month")}
          columns={[
            { id: "id", label: t("Month") },
            { id: "days", label: t("Days") },
            { id: "sum", label: t("Sum") },
          ]}
          rows={[
            { id: t("January"), days: 8, sum: "€4,160" },
            { id: t("February"), days: 12, sum: "€6,240" },
            { id: t("March"), days: 3, sum: "€1,560" },
          ]}
        />
  ),
  card: (t) => (
    <K.Card>
      <K.Text strong>{t("Mission at Kiln Studio")}</K.Text>
    </K.Card>
  ),
  image: (t) => <Image src="missing.png" alt={t("The shop from the street")} caption={t("May")} />,
  people: (t) => (
    <AvatarGroup
      people={[{ name: "Nadia" }, { name: "Karim" }, { name: "Olga" }]}
      text={t("Nadia, Karim and 4 more")}
    />
  ),
  document: (t) => (
    <DocumentView
      draft
      title={t("Invoice")}
      number="2027-041"
      to={[t("Kiln Studio"), "12 Rue des Lilas, Lille"]}
      lines={[
        { text: t("Design of the shop"), description: t("8 days at €520"), amount: "€4,160.00" },
      ]}
      sums={[[t("Tax 20%"), "€832.00"]]}
      total={[t("To pay"), "€4,992.00"]}
      footer={t("Pay within 30 days.")}
    />
  ),
  bars: (t) => (
    <Keeps start="Tue">
      {(selected, onSelect) => (
        <BarChart
          title={t("Tuesday was the longest day")}
          bars={days}
          {...{ selected, onSelect }}
        />
      )}
    </Keeps>
  ),
  shares: (t) => (
    <Shares
      title={t("Most of it is paid")}
      bars={[
        { id: "paid", value: 61, text: "€6,100", label: t("paid") },
        { id: "due", value: 28, text: "€2,800", label: t("due") },
        { id: "late", value: 11, text: "€1,100", label: t("late") },
      ]}
    />
  ),
  steps: (t) => (
    <Stepper
      across
      label={t("Payment")}
      steps={[
        { text: t("Sent"), date: t("4 Jan"), status: "done" },
        { text: t("Seen"), date: t("5 Jan"), status: "now" },
        { text: t("Paid"), date: t("28 Jan"), status: "later" },
      ]}
    />
  ),
  progress: (t) => <SegmentedProgress label={t("3 of 8 days worked")} value={3} total={8} />,
  "diff/text": (t) => (
    <TextDiff
      before={t("Payment is due after 30 days.")}
      after={t("Payment is due after 14 days, by transfer.")}
    />
  ),
  "diff/rows": (t) => (
    <DiffView
      names={[t("Kiln Studio"), t("Orsel House")]}
      rows={[{ label: t("Price a day"), values: ["€520", "€480"] }]}
    />
  ),
  timeline: (t) => (
    <Keeps start="b">
      {(value, onChange) => (
        <TimelineSlider
          label={t("Versions of the contract")}
          {...{ value, onChange }}
          marks={[
            { id: "a", label: t("Written, 2 January") },
            { id: "b", label: t("Changed by Karim, 3 January") },
            { id: "c", label: t("Now") },
          ]}
        />
      )}
    </Keeps>
  ),
  empty: (t) => (
    <K.EmptyState
      title={t("Nobody has written yet.")}
      description={t("Your first message starts it.")}
      action={{ label: t("Write to a client"), onPress: nothing }}
    />
  ),
};

const fields: Record<string, Sample> = {
  "field/wrong": (t) => (
    <K.TextField
      label={t("Mail")}
      type="email"
      value="nadia@kiln"
      onChange={nothing}
      error={t("The end of the address is missing, such as .com.")}
    />
  ),
  "field/long": (t) => (
    <Keeps start={t("We begin on Monday. The keys are at the bakery next door, ask for Olga.")}>
      {(value, onChange) => (
        <K.TextField label={t("Note")} multiline {...{ value, onChange }} maxLength={75} />
      )}
    </Keeps>
  ),
  "field/number": (t) => (
    <Keeps start={8 as number | null}>
      {(value, onChange) => (
        <K.NumberField label={t("Days")} unit={t("days")} {...{ value, onChange }} />
      )}
    </Keeps>
  ),
  "select/dark": () => <DarkModePicker />,
  "select/short": (t) => (
    <Keeps start="Day">
      {(value, onChange) => (
        <K.Select
          label={t("Paid by")}
          {...{ value, onChange }}
          options={["Day", "Hour", "Job"].map((one) => ({ value: one, label: t(one) }))}
        />
      )}
    </Keeps>
  ),
  "select/many": (t) => (
    <Keeps start={["Mail"] as string[]}>
      {(value, onChange) => (
        <K.Select
          multiple
          label={t("Send it by")}
          {...{ value, onChange }}
          options={["Mail", "Phone"].map((one) => ({ value: one, label: t(one) }))}
        />
      )}
    </Keeps>
  ),
  "select/long": (t) => (
    <Keeps start="France">
      {(value, onChange) => (
        <K.Select
          label={t("Country")}
          {...{ value, onChange }}
          options={countries.map((one) => ({ value: one, label: t(one) }))}
        />
      )}
    </Keeps>
  ),
  checkbox: (t) => (
    <K.Checkbox label={t("All papers of January")} value onChange={nothing} />
  ),
  dates: (t) => (
    <Keeps start={["2027-01-12", "2027-01-21"] as const}>
      {([from, to], set) => (
        <DateRangePicker
          labels={[t("From"), t("To")]}
          {...{ from, to }}
          onChange={(a, b) => set([a, b] as never)}
        />
      )}
    </Keeps>
  ),
  time: (t) => (
    <Keeps start="09:30">
      {(value, onChange) => <TimeField label={t("At")} {...{ value, onChange }} />}
    </Keeps>
  ),
  files: (t) => (
    <FileUpload
      label={t("The signed contract")}
      onAdd={nothing}
      files={[
        { id: "a", name: "contract.pdf", description: t("PDF, 2 pages") },
        {
          id: "b",
          name: "shop.jpg",
          description: t("4 of 12 MB"),
          progress: 0.34,
          action: { label: t("Stop"), onPress: nothing },
        },
      ]}
    />
  ),
  tiles: (t) => (
    <TileSelect
      label={t("Rooms")}
      selected="Garden room"
      onSelect={nothing}
      tiles={["Garden room", "Under the roof"].map((label) => ({
        id: label,
        label: t(label),
        image: { src: "none", alt: t("No picture yet") },
      }))}
    />
  ),
};

const talk: Record<string, Sample> = {
  message: (t) => (
    <K.ChatMessage who={t("You")} when="10:44" fromMe text={t("Yes, I will.")} status={t("Seen")} />
  ),
  "agent/works": (t) => (
    <K.AgentActivity
      who="Tender Watch"
      text={t("Reading 14 new tenders")}
      loading
      stop={{ label: t("Stop"), onPress: nothing }}
      steps={[
        { text: t("Opened the list"), status: "done" },
        { text: t("Reading"), status: "now" },
      ]}
    />
  ),
  "agent/asks": (t) => (
    <K.AgentActivity who="Tender Watch" text={t("May I send this answer to Kiln Studio?")}>
      <K.ConfirmButtons
        confirm={{ label: t("Send it"), onPress: nothing }}
        cancel={{ label: t("Don't"), onPress: nothing }}
      />
    </K.AgentActivity>
  ),
  "agent/made": (t) => (
    <AiContent
      text={t("Written by an AI from two mails.")}
      sources={[{ label: t("Show them"), onPress: nothing }]}
      reason={t("Nadia asked for a short answer.")}
      unsure={t("The day is a guess.")}
    >
      <K.Text>{t("We can begin on Monday at nine.")}</K.Text>
    </AiContent>
  ),
  permission: (t) => (
    <Keeps start={"ask" as Permission}>
      {(value, onChange) => (
        <PermissionCard
          text={t("Answer clients by mail, at most 20 a day")}
          {...{ value, onChange }}
        />
      )}
    </Keeps>
  ),
};

const more: Record<string, Sample> = {
  banner: (t) => (
    <K.Banner
      text={t("No network. What you do is kept here.")}
      action={{ label: t("Try now"), onPress: nothing }}
    />
  ),
  sheet: (t) => (
    <Keeps start={false}>
      {(open, set) => (
        <>
          <K.Button variant="ghost" onPress={() => set(true)}>
            {t("Give it to somebody else")}
          </K.Button>
          <K.Sheet open={open} onClose={() => set(false)} title={t("Give it to somebody else")}>
            <K.Button onPress={() => set(false)}>{t("Give it")}</K.Button>
          </K.Sheet>
        </>
      )}
    </Keeps>
  ),
  why: (t) => (
    <InfoPopover label={t("Why?")}>{t("Two of your clients asked for it this week.")}</InfoPopover>
  ),
  rolling: (t) => (
    <Keeps start={3}>
      {(count, set) => (
        <K.Row>
          <K.Text size="large">
            <RollingValue>{String(count)}</RollingValue> {t("in the basket")}
          </K.Text>
          <K.Button variant="ghost" onPress={() => set(count + 1)}>
            {t("One more")}
          </K.Button>
        </K.Row>
      )}
    </Keeps>
  ),
};

export const samples: Record<string, Sample> = { ...words, ...shown, ...fields, ...talk, ...more };
