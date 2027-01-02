import {
  ask,
  Button,
  Column,
  ConfirmButtons,
  List,
  ListItem,
  NotFound,
  Page,
  Section,
  Select,
  Text,
  TextField,
  useAsk,
  useCopy,
  useSay,
  type User,
} from "sawhorse/react";
import { useState, type FormEvent } from "react";
import { loginOf } from "./metadata.ts";

interface Ways {
  user: User | null;
  /** The organization they work in. */
  place?: string;
  organizations: boolean;
}
interface Provider {
  providerId: string;
  organizationId: string | null;
  domain: string;
  domainVerified: boolean;
  type: "saml" | "oidc";
}
const account = <T,>(path: string, body?: unknown): Promise<T> => ask<T>(`/api/auth/${path}`, body);

/** The page /account/company-login: a company brings its own login. */
export function CompanyLogin() {
  const say = useSay();
  const ways = useAsk<Ways>("/api/auth/ways");
  if (!ways) return null;
  if (!ways.organizations) return <NotFound />;
  const { user, place } = ways;
  return (
    <Page
      title={say("Company login")}
      {...(user && { back: { label: say("Organization"), href: "/account/organization" } })}
    >
      {user ? (
        <Inside {...{ user, place }} />
      ) : (
        <Button href="/sign-in?back=/account/company-login">{say("Sign in")}</Button>
      )}
    </Page>
  );
}
function Inside({ user, place }: { user: User; place: string | undefined }) {
  const say = useSay();
  if (!place)
    return (
      <>
        <Text>{say("A login belongs to an organization. Open one first, or choose yours.")}</Text>
        <Button href="/account/organization">{say("Organization")}</Button>
      </>
    );
  if (!user.roles.some((one) => /^organization:(owner|admin)$/.test(one)))
    return <Text>{say("An owner or an admin of your organization looks after this.")}</Text>;
  return <Of key={place} place={place} />;
}

/** For a press: what went wrong, and whether it is still at work. */
function useWork(after: () => unknown) {
  const say = useSay();
  const [error, setError] = useState<string>();
  const [loading, setLoading] = useState(false);
  const run = (work: () => Promise<unknown>) => async (event?: FormEvent) => {
    event?.preventDefault();
    setLoading(true);
    setError(undefined);
    await work().then(after, (caught: Error) => setError(say(caught.message)));
    setLoading(false);
  };
  return { error, loading, run };
}

function Of({ place }: { place: string }) {
  const say = useSay();
  const [turn, setTurn] = useState(0);
  const said = useAsk<{ providers: Provider[] }>(`/api/auth/sso/providers?turn=${turn}`);
  const again = () => setTurn(turn + 1);
  if (!said) return null;
  const mine = said.providers.find((one) => one.organizationId === place);
  if (!mine) return <New place={place} onDone={again} />;
  return (
    <>
      {mine.domainVerified ? (
        <>
          <Text strong>
            {say(`Everybody with an address at ${mine.domain} signs in with your company's login.`)}
          </Text>
          <Only {...mine} />
        </>
      ) : (
        <Prove {...mine} onDone={again} />
      )}
      <Remove {...mine} onDone={again} />
    </>
  );
}

/** Whether the company's login is the only way in for its people. */
function Only({ providerId }: Provider) {
  const say = useSay();
  const [turn, setTurn] = useState(0);
  const [asks, setAsks] = useState(false);
  const said = useAsk<{ required: boolean }>(
    `/api/auth/sso/required?${new URLSearchParams({ providerId, turn: `${turn}` })}`,
  );
  const { error, loading, run } = useWork(() => {
    setAsks(false);
    setTurn(turn + 1);
  });
  const set = (required: boolean) =>
    void run(() => account("sso/require", { providerId, required }))();
  if (!said) return null;
  if (said.required)
    return (
      <>
        <Text>
          {say(
            "There is no other way in for them. Owners can still sign in with a code, in case the login breaks.",
          )}
        </Text>
        {error && <Text strong>{error}</Text>}
        <Button variant="ghost" loading={loading} onPress={() => set(false)}>
          {say("Allow other ways again")}
        </Button>
      </>
    );
  if (!asks) return <Button onPress={() => setAsks(true)}>{say("Allow only this login")}</Button>;
  return (
    <Column>
      <Text>
        {say(
          "Codes by mail, passkeys and other accounts then stop working for your people, and everybody but the owners signs in once more. Try the login yourself first.",
        )}
      </Text>
      <ConfirmButtons
        confirm={{ label: say("Allow only this login"), loading, onPress: () => set(true) }}
        cancel={{ label: say("Cancel"), onPress: () => setAsks(false) }}
        status={error ? { text: error, urgent: true } : undefined}
      />
    </Column>
  );
}

/** Values to carry to another program, by what they are called there. */
function ToCopy({ label, values }: { label: string; values: Record<string, string> }) {
  const say = useSay();
  return (
    <List label={label}>
      {Object.entries(values).map(([name, value]) => (
        <ListItem key={name} title={say(name)} description={value} value={<Copy value={value} />} />
      ))}
    </List>
  );
}
function Copy({ value }: { value: string }) {
  const say = useSay();
  const { copied, copy } = useCopy();
  return (
    <Button variant="ghost" onPress={() => void copy(value)}>
      {say(copied ? "Copied" : "Copy")}
    </Button>
  );
}

type Kind = "saml" | "oidc";
/** What a company enters at its own login. */
const HERE: Record<Kind, (origin: string, place: string) => Record<string, string>> = {
  saml: (origin, place) => ({
    "Address for answers (ACS URL)": `${origin}/api/auth/sso/saml2/sp/acs/${place}`,
    "Name of this program (Entity ID)": origin,
  }),
  oidc: (origin, place) => ({
    "Address for answers (redirect URI)": `${origin}/api/auth/sso/callback/${place}`,
  }),
};
interface Given {
  kind: Kind;
  domain: string;
  metadata: string;
  issuer: string;
  clientId: string;
  clientSecret: string;
}
const NOTHING: Given = {
  kind: "saml",
  domain: "",
  metadata: "",
  issuer: "",
  clientId: "",
  clientSecret: "",
};
/** What the company gave, as the server takes it. Undefined: its metadata isn't any. */
function loginFrom({ kind, metadata, ...given }: Given, origin: string): object | undefined {
  const issuer = given.issuer.trim();
  const clientId = given.clientId.trim();
  const clientSecret = given.clientSecret.trim();
  if (kind === "oidc") return { issuer, oidcConfig: { clientId, clientSecret } };
  const login = loginOf(metadata);
  const idpMetadata = { metadata };
  const how = { ...login, issuer: origin, wantAssertionsSigned: true, idpMetadata };
  return login && { issuer: origin, samlConfig: how };
}

function New({ place, onDone }: { place: string; onDone: () => void }) {
  const say = useSay();
  const [given, setGiven] = useState(NOTHING);
  const { kind } = given;
  const change = (more: Partial<Given>) => setGiven({ ...given, ...more });
  const { error, loading, run } = useWork(onDone);
  const { origin } = location;
  const send = async () => {
    const login = loginFrom(given, origin);
    if (!login)
      throw new Error("This isn't the metadata of a login. It begins with <EntityDescriptor.");
    const domain = given.domain.trim().toLowerCase();
    await account("sso/register", { providerId: place, organizationId: place, domain, ...login });
    await account("sso/request-domain-verification", { providerId: place });
  };
  return (
    <form onSubmit={(event) => void run(send)(event)}>
      <Column>
        <Text>
          {say(
            "Your people sign in here with the login they have at work already, such as Microsoft, Google or Okta. Whoever leaves your company then can't sign in here either.",
          )}
        </Text>
        <Select
          label={say("Kind")}
          value={kind}
          onChange={(value) => change({ kind: value as Kind })}
          options={[
            { value: "saml", label: "SAML" },
            { value: "oidc", label: "OpenID Connect" },
          ]}
        />
        <Section title={say("1. Enter this in your company's login")}>
          <ToCopy
            label={say("1. Enter this in your company's login")}
            values={HERE[kind](origin, place)}
          />
        </Section>
        <Theirs {...{ given, change }} />
        {error && <Text strong>{error}</Text>}
        <Button type="submit" loading={loading}>
          {say("Go on")}
        </Button>
      </Column>
    </form>
  );
}
/** What the login of the company says about itself. */
function Theirs({ given, change }: { given: Given; change: (more: Partial<Given>) => void }) {
  const say = useSay();
  const field = (name: keyof Given, label: string, more = {}) => (
    <TextField
      label={say(label)}
      value={given[name]}
      onChange={(value) => change({ [name]: value })}
      required
      {...more}
    />
  );
  return (
    <Section title={say("2. Enter here what it gives you")}>
      {given.kind === "saml" ? (
        field("metadata", "Its metadata, as XML", { multiline: true })
      ) : (
        <>
          {field("issuer", "Its address (issuer)", { type: "url" })}
          {field("clientId", "Client ID")}
          {field("clientSecret", "Client secret", { type: "password", autoComplete: "off" })}
        </>
      )}
      {field("domain", "What stands behind the @ in your people's addresses", {
        placeholder: "company.example",
      })}
    </Section>
  );
}

function Prove({ providerId, domain, onDone }: Provider & { onDone: () => void }) {
  const say = useSay();
  const [token, setToken] = useState<string>();
  const { error, loading, run } = useWork(onDone);
  const show = useWork(() => {});
  const askForIt = async () => {
    const path = "sso/request-domain-verification";
    setToken(
      (await account<{ domainVerificationToken: string }>(path, { providerId }))
        .domainVerificationToken,
    );
  };
  return (
    <Section title={say(`3. Show that ${domain} is yours`)}>
      <Column>
        <Text>
          {say(
            "Add a TXT record with these two values where your domain is looked after. It can take an hour until it is seen everywhere. Until then everybody signs in as before.",
          )}
        </Text>
        {token ? (
          <>
            <ToCopy
              label={say("Show the record")}
              values={{ Name: `_sawhorse-${providerId}.${domain}`, Value: token }}
            />
            {error && <Text strong>{say("The record isn't there yet. Try it again later.")}</Text>}
            <Button
              loading={loading}
              onPress={() => void run(() => account("sso/verify-domain", { providerId }))()}
            >
              {say("Look for it")}
            </Button>
          </>
        ) : (
          <>
            {show.error && <Text strong>{show.error}</Text>}
            <Button loading={show.loading} onPress={() => void show.run(askForIt)()}>
              {say("Show the record")}
            </Button>
          </>
        )}
      </Column>
    </Section>
  );
}

function Remove({ providerId, onDone }: Provider & { onDone: () => void }) {
  const say = useSay();
  const [asks, setAsks] = useState(false);
  const { error, loading, run } = useWork(onDone);
  if (!asks)
    return (
      <Button variant="ghost" onPress={() => setAsks(true)}>
        {say("Remove this login")}
      </Button>
    );
  return (
    <Column>
      <Text>{say("Your people then sign in with a code by mail. Their accounts stay.")}</Text>
      <ConfirmButtons
        confirm={{
          label: say("Remove"),
          loading,
          onPress: () => void run(() => account("sso/delete-provider", { providerId }))(),
        }}
        cancel={{ label: say("Cancel"), onPress: () => setAsks(false) }}
        status={error ? { text: error, urgent: true } : undefined}
      />
    </Column>
  );
}
