import { ActionForm, NotFound, Page, Section, Text, useList, useUser } from "sawhorse/react";
import { decide } from "../../actions/decide.ts";
import { idea } from "../../models/idea.ts";

export default function One({ params: { id } }: { params: { id: string } }) {
  const user = useUser();
  const { rows, loading } = useList(idea, { where: { id } });
  const [one] = rows;
  if (!one) return loading ? <Page children={null} /> : <NotFound />;
  return (
    <Page title={one.title} description={one.why ?? ""} back={{ label: "All ideas", href: "/" }}>
      {one.why && <Text>{one.why}</Text>}
      <Text muted>This idea is {one.state}.</Text>
      {user?.roles.includes("keeper") && (
        <Section title="Decide">
          <ActionForm
            action={decide}
            values={{ id, state: one.state }}
            hidden={["id"]}
            label="Save"
          />
        </Section>
      )}
    </Page>
  );
}
