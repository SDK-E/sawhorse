import { ActionForm, DescriptionList, Page, Section, Table } from "sawhorse/react";
import { Calls } from "./happened.tsx";
import { columnsOf, factsOf, Lines, Until, useAsked, type About, type Known } from "./know.tsx";

/** What can be started here, and what something else starts. Jobs have a page of their own. */
const KINDS = ["Action", "Workflow", "Listener", "Webhook"];

/** All that can be done in the project. */
export const Actions = ({ things }: About) => (
  <Page title="Actions">
    {KINDS.map((kind) => {
      const all = things.filter((thing) => thing.kind === kind.toLowerCase());
      return (
        all.length > 0 && (
          <Section key={kind} title={`${kind}s`}>
            {linesTo("actions", kind, all)}
          </Section>
        )
      );
    })}
  </Page>
);
const isModel = ({ kind }: Known): boolean => kind === "model";
/** All models. */
export const Data = ({ things }: About) => (
  <Page title="Data">{linesTo("data", "Data", things.filter(isModel))}</Page>
);
const linesTo = (part: string, label: string, things: Known[]) => (
  <Lines
    label={label}
    of={things.map(({ name, title, description, schedule }) => ({
      id: name,
      title,
      description,
      end: schedule,
      href: `/admin/${part}/${name}`,
    }))}
  />
);

/** One of them: who may, its form, and how it went lately. */
export function Doing({ thing, roles }: { thing: Known; roles: readonly string[] }) {
  const { kind, name, title, description, asks, schedule, roles: wanted } = thing;
  const starts = kind === "action" || kind === "workflow";
  const may = !wanted || wanted.some((role) => roles.includes(role));
  const all = starts || kind === "agent" ? "everybody" : "the project itself";
  const facts = factsOf({
    "Who may": wanted?.join(", ") ?? all,
    "Needs a yes of": asks === true ? "whoever asked" : asks,
    When: schedule,
  });
  return (
    <Page title={title} intro={description}>
      <DescriptionList items={facts} />
      {starts && may && (
        <Section title="Do it">
          <ActionForm action={thing} />
        </Section>
      )}
      <Section title="Lately">
        <Calls query={`name=${name}`} />
      </Section>
    </Page>
  );
}

type Used = { id: string; name: string; model: string; runs: number; cost?: number };
const COLUMNS = columnsOf({
  name: "Agent",
  model: "Model",
  runs: "Runs",
  failed: "Failed",
  read: "Tokens read",
  written: "Tokens written",
});

/** What each agent did in the last 30 days, and what that took. */
export function Agents({ currency = "" }: About) {
  const asked = useAsked<Used[]>("/api/admin/agents");
  return (
    <Page title="Agents" intro="The last 30 days." wide>
      <Until asked={asked}>
        {(rows) => (
          <Table
            label="Agents"
            rows={rows}
            columns={[
              ...COLUMNS,
              ...(rows.some(({ cost }) => cost) ? [{ id: "cost", label: `Cost ${currency}` }] : []),
            ]}
            href={({ name }) => `/admin/agents/${name}`}
            empty="No agents."
          />
        )}
      </Until>
    </Page>
  );
}
