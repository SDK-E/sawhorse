import { useState } from "react";
import { ask, Button, DescriptionList, Page, Select, TextField } from "sawhorse/react";
import { factsOf, Lines, Until, useAsked, type About } from "./know.tsx";

interface Person {
  id: string;
  name: string;
  email: string;
  role?: string | null;
  banned?: boolean | null;
  createdAt: string;
}
type Found = { users: Person[]; total: number };
const PEOPLE = "/api/auth/admin/list-users?limit=100";
const rolesOf = ({ role }: Person): string[] => (role ?? "").split(",").filter(Boolean);
const lineOf = (person: Person) => ({
  id: person.id,
  title: person.email,
  description: person.banned ? "Locked out" : rolesOf(person).join(", "),
  urgent: person.banned === true,
  end: person.createdAt,
  href: `/admin/people/${person.id}`,
});

/** Everybody who signed in once. The sign-in itself shows them to admins only. */
export function People() {
  const [text, setText] = useState("");
  const search = `&searchField=email&searchOperator=contains&searchValue=${encodeURIComponent(text)}`;
  const asked = useAsked<Found>(PEOPLE + (text && search));
  return (
    <Page title="People">
      <TextField label="Search by mail address" type="search" value={text} onChange={setText} />
      <Until asked={asked}>{({ users }) => <Lines label="People" of={users.map(lineOf)} />}</Until>
    </Page>
  );
}

/** Every role the project speaks of: in the rules of a model, at an action, or as who has to say yes. */
const rolesIn = ({ things }: About): string[] =>
  things
    .flatMap(({ rules = [], roles = [], asks }) => [
      ...rules.flatMap((rule) => (rule.startsWith("role:") ? [rule.slice("role:".length)] : [])),
      ...roles,
      ...(typeof asks === "string" ? [asks] : []),
    ])
    .filter((role) => role !== "user" && !role.startsWith("organization:"));

/** One person: their roles, and whether they may come in. */
export function OnePerson({ id, about }: { id: string; about: About }) {
  const asked = useAsked<Found>(`${PEOPLE}&filterField=id&filterOperator=eq&filterValue=${id}`);
  const [chosen, setChosen] = useState<string[]>();
  const [said, setSaid] = useState("");
  const send = (what: string, more = {}) =>
    ask(`/api/auth/admin/${what}`, { userId: id, ...more })
      .then(asked.again)
      .then(
        () => setSaid("Saved."),
        ({ message }: Error) => setSaid(message),
      );
  return (
    <Until asked={asked}>
      {({ users: [person] }) => {
        if (!person) return <Page>There is no such person.</Page>;
        const has = rolesOf(person);
        const all = new Set(["admin", ...rolesIn(about), ...has.filter((role) => role !== "user")]);
        const { banned, name, email, createdAt } = person;
        const lock = () => void send(banned ? "unban-user" : "ban-user");
        return (
          <Page title={email} back={{ label: "People", href: "/admin/people" }}>
            <DescriptionList items={factsOf({ Name: name || null, "Here since": createdAt })} />
            <Select
              multiple
              label="Roles"
              options={[...all].map((role) => ({ value: role, label: role }))}
              value={chosen ?? has}
              onChange={setChosen}
            />
            <Button status={said} onPress={() => void send("set-role", { role: chosen ?? has })}>
              Save
            </Button>
            {id !== about.who && (
              <Button variant="ghost" onPress={lock}>
                {banned ? "Let them in again" : "Lock them out"}
              </Button>
            )}
          </Page>
        );
      }}
    </Until>
  );
}
