import { useState } from "react";
import { AppShell, EmptyState, List, ListItem, Page, Section } from "sawhorse/react";
import { TextField, ThemeProvider, Value } from "sawhorse/react";
import { useAsked } from "./asked.ts";
import type { Described } from "./describe.ts";
import { One } from "./one.tsx";

type Frame = { name: string; menu: { label: string; href: string }[] };
/** Everything at `/admin/settings`. Where there are admin pages, inside their frame. */
export default function Settings({ params: { name } }: { params: { name?: string } }) {
  const { value: frame, error } = useAsked<Frame>("/api/admin/about");
  const page = name ? <One name={name} /> : <All />;
  return (
    <ThemeProvider>
      {error && page}
      {frame && (
        <AppShell name={frame.name} items={frame.menu} current="/admin/settings">
          {page}
        </AppShell>
      )}
    </ThemeProvider>
  );
}

/** Nothing yet, or what went wrong with the way to sign in. */
export const Refused = ({ error }: { error: Error | undefined }) => (
  <Page>
    {error && (
      <EmptyState
        title={error.message}
        action={{ label: "Sign in", href: `/sign-in?back=${location.pathname}` }}
      />
    )}
  </Page>
);

/** All settings under their words, with a search. */
function All() {
  const { value: all, error } = useAsked<Described[]>("/api/settings/all");
  const [text, setText] = useState("");
  if (!all) return <Refused error={error} />;
  const found = all.filter(({ title, description, section }) =>
    `${title} ${description} ${section}`.toLowerCase().includes(text.toLowerCase()),
  );
  const sections = Map.groupBy(found, ({ section = "More" }) => section);
  return (
    <Page title="Settings" intro="What you change here counts at once, without a new version.">
      <TextField label="Search" type="search" value={text} onChange={setText} />
      {[...sections].map(([section, lines]) => (
        <Section key={section} title={section}>
          <List label={section}>
            {lines.map((line) => (
              <ListItem
                key={line.name}
                title={line.title}
                description={moreOf(line)}
                value={<Value field={line.field} value={line.value} />}
                href={`/admin/settings/${line.name}`}
              />
            ))}
          </List>
        </Section>
      ))}
      {found.length === 0 && <EmptyState title="Nothing has these words." />}
    </Page>
  );
}
const moreOf = ({ changed, exceptions, planned }: Described): string => {
  const more = [exceptions && `exceptions: ${exceptions}`, planned && `planned: ${planned}`];
  return [changed ? "Changed" : "As it came", ...more.filter(Boolean)].join(", ");
};
