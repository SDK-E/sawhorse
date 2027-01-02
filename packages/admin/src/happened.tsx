import { useState } from "react";
import { Approval, ask, Button, Card, DescriptionList, Page, Section } from "sawhorse/react";
import { Table, Text, useAction } from "sawhorse/react";
import { factsOf, Lines, Until, useAsked, type About, type Line } from "./know.tsx";

const SOON = 5000;
const STATES: Record<string, string> = {
  queued: "Waits its turn",
  running: "At work",
  waiting: "Waits",
  begun: "May have gone out",
  done: "Done",
  failed: "Failed",
};
type Question = Parameters<typeof Approval>[0]["question"];

/** What waits for a yes, what failed and what is at work. */
export function Now({ things }: About) {
  const waiting = useAsked<Question[]>("/api/calls?waiting", SOON);
  const tools = Object.fromEntries(things.map((thing) => [thing.name, thing]));
  return (
    <Page title="Now">
      <Section title="Waits for your yes">
        <Until asked={waiting}>
          {(questions) =>
            questions.map((question) => (
              <Card key={question.id}>
                <Approval {...{ question, tools }} onAnswer={waiting.again} />
              </Card>
            ))
          }
        </Until>
        {waiting.value?.length === 0 && "Nothing."}
      </Section>
      <Section
        title="Failed in 7 days"
        action={{ label: "All that happened", href: "/admin/calls" }}
      >
        <Calls query="state=failed" />
      </Section>
      <Section title="At work and in the queue">
        <Calls query="state=open" />
      </Section>
    </Page>
  );
}

/** Why it failed: in its own words where one may read them, else what kind of error it was. */
const troubleOf = ({ trouble, code, id }: Line): string | null =>
  trouble ??
  (code === "unexpected"
    ? `An error nobody expected. The server's output has it at "call ${id}".`
    : code);

const lineOf = (line: Line) => ({
  id: line.id,
  title: line.times! > 1 ? `${line.title}, ${line.times} times` : line.title,
  description: `${line.by}: ${troubleOf(line) ?? STATES[line.status]}`,
  urgent: line.status === "failed",
  end: line.at,
  href: `/admin/calls/${line.id}`,
});
/** A list of calls, the newest first. */
export function Calls({ query }: { query: string }) {
  const asked = useAsked<Line[]>(`/api/admin/calls?${query}`, SOON);
  return <Until asked={asked}>{(lines) => <Lines label="Calls" of={lines.map(lineOf)} />}</Until>;
}

/** Everything, the newest first. */
export const Happened = () => (
  <Page title="All that happened" back={{ label: "Now", href: "/admin" }}>
    <Calls query="limit=500" />
  </Page>
);

type Step = Line & { mine: boolean; input: unknown; output: unknown };
type Change = { id: string; model: string; record: string; made: boolean };

/** One call: how it went, its steps, and what it changed. */
export function Call({ id, about }: { id: string; about: About }) {
  const asked = useAsked<{ calls: [Step, ...Step[]]; changes: Change[] }>(`/api/admin/calls/${id}`);
  return (
    <Until asked={asked}>
      {({ calls: [call, ...steps], changes }) => (
        <Page title={call.title} back={{ label: "All that happened", href: "/admin/calls" }}>
          <DescriptionList items={partsOf(call)} />
          {call.code && !call.mine && about.readErrors && <WholeError id={id} />}
          {changes.length > 0 && <Changes {...{ id, changes }} />}
          {steps.length > 0 && <Table title="Steps" rows={steps} columns={STEP} />}
        </Page>
      )}
    </Until>
  );
}
const STEP = [
  { id: "title", label: "Step" },
  { id: "status", label: "State", render: ({ status }: Step) => STATES[status] },
  { id: "tries", label: "Tries" },
  { id: "at", label: "Begun" },
  { id: "code", label: "Error", render: troubleOf },
];
const partsOf = (call: Step) =>
  factsOf({
    State: STATES[call.status],
    For: call.by,
    Through: call.agent,
    Begun: call.at,
    Ended: call.ended,
    Tries: call.tries,
    Error: troubleOf(call),
    "Went in": call.mine ? call.input : "Only they see it",
    "Came out": call.mine ? call.output : "Only they see it",
  });

/** The text of an error in somebody else's call, once one asks for it. */
function WholeError({ id }: { id: string }) {
  const [text, setText] = useState("That you read it is written down.");
  const read = () =>
    ask<{ trouble: string }>(`/api/admin/errors/${id}`, {}).then(
      ({ trouble }) => setText(trouble),
      ({ message }: Error) => setText(message),
    );
  return (
    <Button variant="ghost" onPress={() => void read()} status={text}>
      Read the whole error
    </Button>
  );
}

const TAKE_BACK = { name: "admin-take-back" } as never;
/** The records it touched, and a button that puts them back. */
function Changes({ id, changes }: { id: string; changes: Change[] }) {
  const { run, loading, status } = useAction<{ call: string }, number>(TAKE_BACK);
  const back = () => run({ call: id }).then((n) => n !== undefined && location.reload());
  // A model with `history: false` leaves one line without a record: that something happened there.
  const none = changes.filter(({ record }) => !record).map(({ model }) => model);
  const line = ({ id: at, model, record, made }: Change) => ({
    id: at,
    title: `${record ? (made ? "Made" : "Changed") : "Written, and no history kept"}: ${model}`,
    ...(record && { href: `/admin/data/${model}/${record}` }),
  });
  return (
    <Section title="Records">
      <Lines label="Records" of={changes.map(line)} />
      {none.length > 0 ? (
        <Text muted>{`This can't be taken back: no history is kept of ${none.join(", ")}.`}</Text>
      ) : (
        <Button variant="ghost" {...{ loading, status }} onPress={() => void back()}>
          Take it back
        </Button>
      )}
    </Section>
  );
}
