import { Jobs } from "./by-itself.tsx";
import { AppShell, EmptyState, FieldKinds, Page, ThemeProvider } from "sawhorse/react";
import { Record, Records } from "./data.tsx";
import { Actions, Agents, Data, Doing } from "./doing.tsx";
import { Call, Happened, Now } from "./happened.tsx";

import { useAsked, type About } from "./know.tsx";
import { link, Models } from "./links.tsx";
import { OnePerson, People } from "./people.tsx";

type Address = { part?: string; name?: string; id?: string };

/** Everything at `/admin`. */
export default function Admin({ params }: { params: Address }) {
  const { value: about, error } = useAsked<About>("/api/admin/about");
  const current = `/admin/${params.part ?? ""}`.replace(/\/$/, "");
  if (error) {
    const signIn = { label: "Sign in", href: `/sign-in?back=${location.pathname}` };
    return (
      <Page>
        <EmptyState title={error.message} action={signIn} />
      </Page>
    );
  }
  if (!about) return <Page>{null}</Page>;
  return (
    <ThemeProvider>
      <Models value={about.things}>
        <FieldKinds value={{ link }}>
          <AppShell name={about.name} items={about.menu} current={current}>
            <Part {...params} about={about} />
          </AppShell>
        </FieldKinds>
      </Models>
    </ThemeProvider>
  );
}

const PARTS = {
  "": Now,
  calls: Happened,
  data: Data,
  actions: Actions,
  jobs: Jobs,
  people: People,
  agents: Agents,
};
function Part({ part = "", name, id, about }: Address & { about: About }) {
  const isModel = part === "data";
  const thing = about.things.find((one) => one.name === name && (one.kind === "model") === isModel);
  const All = PARTS[part as keyof typeof PARTS];
  if (!name && All) return <All {...about} />;
  if (name && part === "calls") return <Call id={name} about={about} />;
  if (name && part === "people") return <OnePerson id={name} about={about} />;
  if (!thing) return <Page>There is nothing at this address.</Page>;
  if (!isModel) return <Doing thing={thing} roles={about.roles} />;
  return id ? <Record {...{ model: thing, id, who: about.who }} /> : <Records model={thing} />;
}
