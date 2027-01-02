# Parts

Every part of the kit once, with what one mostly gives it. All come from `"sawhorse/react"`. They fit a phone and a computer, and take the theme of the page.

```tsx
// src/pages/parts.tsx
import { useState } from "react";
import {
  Banner, Button, Card, Checkbox, Column, ConfirmButtons, DatePicker, DescriptionList, EmptyState, List, ListItem, Menu,
  NumberField, Page, Row, Section, Select, Sheet, StatusText, Table, Text, TextField,
} from "sawhorse/react";

const people = [
  { id: "1", name: "Ana", owes: 12, since: "2026-05-12" },
  { id: "2", name: "Ben", owes: 0, since: "2026-11-03" },
];

export default function Parts() {
  const [text, setText] = useState("");
  const [price, setPrice] = useState<number | null>(null);
  const [day, setDay] = useState("");
  const [one, setOne] = useState("red");
  const [some, setSome] = useState<string[]>([]);
  const [on, setOn] = useState(false);
  const [open, setOpen] = useState(false);
  const colors = [
    { value: "red", label: "Red" },
    { value: "blue", label: "Blue" },
  ];
  return (
    <Page title="Parts" wide back={{ label: "Home", href: "/" }} intro={<Text muted>What all of them look like.</Text>}>
      <Banner text="A new version is ready." action={{ label: "Load it", onPress: () => location.reload() }} />
      <Section title="To show" action={{ label: "All members", href: "/" }}>
        <Column>
          <Text size="large" strong>Large and strong</Text>
          <List label="Members" empty={<EmptyState title="Nobody yet." />}>
            {people.map(({ id, name, owes }) => (
              <ListItem key={id} id={id} title={name} description="A member" value={`${owes} euros`} onPress={() => setText(name)} />
            ))}
          </List>
          <DescriptionList items={[["Opened", "12 May"], ["Members", "214"]]} />
          <Table
            label="Members"
            columns={[{ id: "name", label: "Name" }, { id: "since", label: "Since" }, { id: "owes", label: "Owes" }]}
            rows={people}
          />
          <EmptyState title="The orders are coming" loading />
          <Card>One thing with a line around it</Card>
          <StatusText status={{ text: "Saved a minute ago." }} />
        </Column>
      </Section>
      <Section title="To fill in">
        <Column>
          <TextField label="Name" value={text} onChange={setText} />
          <TextField label="Letter" value={text} onChange={setText} multiline maxLength={2000} />
          <TextField label="Mail" type="email" autoComplete="email" value={text} onChange={setText} error="This is no address." />
          <NumberField label="Price" currency="EUR" value={price} onChange={setPrice} />
          <DatePicker label="When" value={day} onChange={setDay} min="2027-01-01" />
          <Select label="Color" options={colors} value={one} onChange={setOne} />
          <Select label="Colors" options={colors} multiple value={some} onChange={setSome} />
          <Checkbox label="I have read it" value={on} onChange={setOn} />
        </Column>
      </Section>
      <Section title="To press">
        <Column>
          <Row>
            <Button onPress={() => setOpen(true)}>Give it away</Button>
            <Button variant="ghost" href="/">Not now</Button>
            <Menu accessibilityLabel="More" items={[{ label: "Copy", onPress: () => {} }, { label: "Delete", onPress: () => {} }]} />
          </Row>
          <ConfirmButtons confirm={{ label: "Yes, delete it", onPress: () => {} }} cancel={{ label: "Keep it", onPress: () => {} }} />
        </Column>
      </Section>
      <Sheet open={open} onClose={() => setOpen(false)} title="Give it away">
        <Button onPress={() => setOpen(false)}>Give it</Button>
      </Sheet>
    </Page>
  );
}
```

A sum is in whole units of its currency, as `field.money` keeps it: 12.5 is 12.50 euros. Each part shows what it takes in your editor, and `pnpm check` says what is wrong with it.

## More parts, to copy

Charts, a board, steps, a switch, files, pictures, a list with its detail beside it, an undo and more are examples and not parts: copy the file, and it is yours.

```sh
pnpm sawhorse make part board
```

It writes `src/parts/board.tsx`, and says what else it needs, if anything. `pnpm sawhorse make part list` says what each is for. There are: `ai-content`, `alert-dialog`, `avatar`, `bar-chart`, `board`, `booking-calendar`, `chat-screen`, `date-range-picker`, `diff-view`, `document-view`, `file-upload`, `fitted-heading`, `hold-button`, `image`, `info-popover`, `permission-card`, `segmented-progress`, `selection-bar`, `sentence-form`, `split-view`, `stat`, `stepper`, `switch`, `tile-select`, `time-field`, `timeline-slider`, `transition`, `undo-toast`, `week-view`.
