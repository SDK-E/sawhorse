import { Chat, Checkbox, Column, Page, Section, Text, useAction, useList } from "sawhorse/react";
import { finishTask } from "../actions/finish-task.ts";
import { planner } from "../agents/planner.ts";
import { task } from "../models/task.ts";
import { theme } from "../parts/theme.ts";

export default function Home() {
  return (
    <Page title="{{title}}" theme={theme} aside={<Tasks />}>
      <Chat agent={planner} label="What is on your mind?" />
    </Page>
  );
}

/** The same list the agent works on. It changes while the agent works. */
function Tasks() {
  const { rows, loading } = useList(task, { order: "created" });
  const { run } = useAction(finishTask);
  return (
    <Section title="Your list">
      <Column gap="sm">
        {rows.map(({ id, title, done }) => (
          <Checkbox
            key={id}
            label={title}
            value={done}
            onChange={(now) => void run({ id, done: now })}
          />
        ))}
        {!loading && rows.length === 0 && <Text muted>What you agree on stands here.</Text>}
      </Column>
    </Section>
  );
}
