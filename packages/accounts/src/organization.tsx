import {
  Button,
  Column,
  List,
  ListItem,
  Row,
  Section,
  Select,
  TextField,
  useSay,
  type User,
} from "sawhorse/react";
import { useState } from "react";
import { account, FormSheet, More, AccountPage, Quiet, useActions, useData } from "./own.tsx";

type Role = "owner" | "admin" | "member";
type Member = { id: string; userId: string; role: Role; user: { name: string; email: string } };
type Invitation = { id: string; email: string; role: Role; status: string };
type Place = { id: string; name: string; members: Member[]; invitations: Invitation[] };

const ROLES = { owner: "Owner", admin: "Admin", member: "Member" };
/** Another organization changes what every page shows, so the page is loaded again. */
const reload = () => location.reload();
const post = (path: string, body: object) => account(`organization/${path}`, body);

/** The page /account/organization: who is in it, who is invited, and which one is open. */
export const Organization = () => (
  <AccountPage title="Organization" path="/account/organization" needs="organizations">
    {(user, { place, companies = false }) => <Places {...{ user, companies }} here={place} />}
  </AccountPage>
);

interface PlacesProps {
  user: User;
  here: string | undefined;
  companies: boolean;
}
function Places({ user, companies, here = "" }: PlacesProps) {
  const say = useSay();
  const [all = []] = useData<Pick<Place, "id" | "name">[]>("organization/list");
  const { act, shown } = useActions(reload);
  const [adding, setAdding] = useState(false);
  const change = (to: string) =>
    void act(() => post("set-active", { organizationId: to || null }))();
  const options = [
    { value: "", label: say("Only me") },
    ...all.map(({ id, name }) => ({ value: id, label: name })),
  ];
  return (
    <>
      {shown}
      {all.length > 0 && (
        <Select label={say("You work here as")} {...{ options }} value={here} onChange={change} />
      )}
      {here && <People {...{ user, companies }} />}
      <Quiet says={say("New organization")} does={() => setAdding(true)} />
      {adding && <NewPlace onClose={() => setAdding(false)} />}
    </>
  );
}

function NewPlace({ onClose }: { onClose: () => void }) {
  const say = useSay();
  const [name, setName] = useState("");
  const work = () => post("create", { name, slug: crypto.randomUUID() });
  return (
    <FormSheet title="New organization" submit="Open it" {...{ work, onDone: reload, onClose }}>
      <TextField label={say("Its name")} value={name} onChange={setName} />
    </FormSheet>
  );
}

function People({ user, companies }: Pick<PlacesProps, "user" | "companies">) {
  const say = useSay();
  const [place, load] = useData<Place>("organization/get-full-organization");
  const { act, sure, shown } = useActions(load);
  if (!place) return null;
  const { id: organizationId, name, members, invitations } = place;
  const leads = user.roles.some((one) => /^organization:(owner|admin)$/.test(one));
  const leave = () =>
    sure({
      title: "Leave this organization?",
      says: "You see nothing of it any more, until somebody invites you again.",
      confirm: "Leave it",
      does: () => post("leave", { organizationId }).then(reload),
    });
  const invited = invitations.filter(({ status }) => status === "pending");
  return (
    <Section title={name}>
      <Column>
        {shown}
        <List label={say("Members")}>
          {members.map((one) => memberLine(one, user, say, act))}
          {invited.map(({ id: invitationId, email, role }) => (
            <ListItem
              key={invitationId}
              title={email}
              description={say("Invited")}
              value={say(ROLES[role])}
              {...(leads && {
                menu: (
                  <More
                    does={{
                      "Take it back": act(() => post("cancel-invitation", { invitationId })),
                    }}
                  />
                ),
              })}
            />
          ))}
        </List>
        <Row>
          {leads && <Leading companies={companies} load={load} />}
          <Quiet says={say("Leave it")} does={leave} />
        </Row>
      </Column>
    </Section>
  );
}

/** What owners and admins can do for the whole organization. */
function Leading({ companies, load }: { companies: boolean; load: () => Promise<unknown> }) {
  const say = useSay();
  const [inviting, setInviting] = useState(false);
  const close = () => setInviting(false);
  return (
    <>
      <Button onPress={() => setInviting(true)}>{say("Invite somebody")}</Button>
      {companies && (
        <Button variant="ghost" href="/account/company-login">
          {say("Company login")}
        </Button>
      )}
      {inviting && <Invite onDone={() => load().then(close)} onClose={close} />}
    </>
  );
}

/** A line of the list. An owner may change everybody else, an admin everybody but owners. */
function memberLine(
  { id: memberId, userId, role, user: { name, email } }: Member,
  me: User,
  say: (text: string) => string,
  act: ReturnType<typeof useActions>["act"],
) {
  const isOwner = me.roles.includes("organization:owner");
  const leads = isOwner || (me.roles.includes("organization:admin") && role !== "owner");
  const others = (Object.keys(ROLES) as Role[]).filter(
    (one) => one !== role && (isOwner || one !== "owner"),
  );
  const does = {
    ...Object.fromEntries(
      others.map((one) => [
        `Make ${ROLES[one].toLowerCase()}`,
        act(() => post("update-member-role", { memberId, role: one })),
      ]),
    ),
    Remove: act(() => post("remove-member", { memberIdOrEmail: memberId })),
  };
  return (
    <ListItem
      key={memberId}
      title={name || email}
      description={email}
      value={say(ROLES[role])}
      {...(leads && userId !== me.id && { menu: <More does={does} /> })}
    />
  );
}

function Invite(ends: { onDone: () => unknown; onClose: () => void }) {
  const say = useSay();
  const [email, setEmail] = useState("");
  const [role, setRole] = useState("member");
  const options = [
    { value: "member", label: say("Member") },
    { value: "admin", label: say("Admin") },
  ];
  const work = () => post("invite-member", { email, role });
  return (
    <FormSheet title="Invite somebody" submit="Send the invitation" {...{ work, ...ends }}>
      <TextField label={say("Their mail address")} type="email" value={email} onChange={setEmail} />
      <Select label={say("What they are here")} {...{ options }} value={role} onChange={setRole} />
    </FormSheet>
  );
}
