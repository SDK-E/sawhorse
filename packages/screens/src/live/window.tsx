import { useState } from "react";
import { Section } from "../layout.tsx";
import { Table } from "../list.tsx";
import type { FieldInfo } from "../values.ts";
import { Steps } from "../window/calls.tsx";
import { Chat } from "./chat.tsx";
import type { AgentInfo, Call } from "./client.ts";
import { useAsk } from "./watch.ts";
import { ActionForm } from "./form.tsx";

/** Something the framework found in the project, and what a page would know of it. */
export interface Found {
  kind: string;
  name: string;
  description?: string | undefined;
  file: string;
  inside?: string;
  shown?: Omit<AgentInfo, "name"> & { title?: string; fields?: FieldInfo[] };
}

/** One thing of the project in the window: to look at, and to try. */
export function Thing({ kind, name, description, file, shown = {} }: Found) {
  const [call, setCall] = useState<string>();
  const tried = kind !== "agent" && kind !== "model";
  return (
    <>
      <h1>{name}</h1>
      <p>{description}</p>
      <p>
        <code>{file}</code>
      </p>
      {kind === "agent" && <Chat agent={{ ...shown, name }} />}
      {kind === "model" && <Records name={name} fields={shown.fields ?? []} />}
      {tried && (
        <Section title="Try it">
          <ActionForm
            action={{ name, title: name, fields: shown.fields ?? [] }}
            to={`/_dev/run/${name}`}
            label="Run it"
            onDone={(made) => setCall((made as Call).id)}
          />
        </Section>
      )}
      {call && <Steps key={call} id={call} />}
    </>
  );
}

/** All records of a model, whoever they belong to. */
function Records({ name, fields }: { name: string; fields: FieldInfo[] }) {
  const rows = useAsk<{ id: string }[]>(`/_dev/models/${name}`);
  if (!rows) return null;
  return (
    <Section title={rows.length === 100 ? "The newest 100" : `All records: ${rows.length}`}>
      <Table of={{ of: { name, title: "", fields }, rows }} title="" label={name} />
    </Section>
  );
}
