import { setTimeout as pause } from "node:timers/promises";
import * as oauth from "openid-client";
import { SawhorseError } from "sawhorse";
import { fail, lose, send } from "./ask.ts";
import { home, open, seal } from "./home.ts";
import { keep, linkOf, note, type Got, type Link } from "./keep.ts";
import type { BySignIn, Question, Service } from "./service.ts";

/** What the package for OAuth has to know of a service. */
function configOf({ title, link }: Service): oauth.Configuration {
  if ("key" in link) throw new SawhorseError("invalid_input", `${title} is linked with a key.`);
  const { id, secret } = link.client();
  const { origin, hostname } = new URL(link.authorize);
  const config = new oauth.Configuration(
    {
      issuer: origin,
      authorization_endpoint: link.authorize,
      token_endpoint: link.token,
      ...(link.revoke && { revocation_endpoint: link.revoke }),
    },
    id,
    {},
    (link.basic ? oauth.ClientSecretBasic : oauth.ClientSecretPost)(secret),
  );
  // A stand-in on one's own computer has no certificate.
  if (hostname === "localhost") oauth.allowInsecureRequests(config);
  return config;
}
const keysOf = (got: oauth.TokenEndpointResponse, refresh?: string): Got => ({
  access: got.access_token,
  refresh: got.refresh_token ?? refresh,
  seconds: got.expires_in,
});

/** New keys for old ones. Of all programs one asks, the others wait for it: the old key may be good only once. */
export async function renew(old: Link): Promise<Link> {
  const { id, version, keys, service, owner } = old;
  const { refresh } = keys;
  if (!refresh) return old;
  const { machine } = home();
  const mine = await machine.rows(
    `update integrations.key set busy = now() + interval '40 seconds'
     where link = $1 and version = $2 and (busy is null or busy < now()) returning 1`,
    [id, version],
  );
  if (mine.length === 0) {
    await pause(100);
    const now = await linkOf(service, owner);
    return now.version === version ? renew(now) : now;
  }
  try {
    const got = await oauth.refreshTokenGrant(configOf(service), refresh);
    await keep(id, keysOf(got, refresh));
  } catch (error) {
    if ((error as { error?: string }).error !== "invalid_grant") {
      await machine.rows("update integrations.key set busy = null where link = $1", [id]);
      throw fail("down", `${service.title} gives no new keys now. Try again later.`, 503);
    }
    await lose(old);
  }
  return linkOf(service, owner);
}

/** Somebody who links an account for themselves or their organization. */
export interface Visit {
  service: Service;
  who: string;
  owner: string;
}
/** What goes along to the service and comes back. Locked, so nobody else can make or read one. */
type State = Omit<Visit, "service"> & { back: string; verifier: string };
const backTo = ({ name }: Service): string =>
  new URL(`/api/integrations/${name}/back`, home().url).href;

/** Where somebody goes to say yes. */
export async function wayTo({ service, ...visit }: Visit, back: string): Promise<string> {
  const config = configOf(service);
  const { scopes, more } = service.link as BySignIn;
  const verifier = oauth.randomPKCECodeVerifier();
  const state: State = { ...visit, back, verifier };
  return oauth.buildAuthorizationUrl(config, {
    redirect_uri: backTo(service),
    ...(scopes && { scope: scopes.join(" ") }),
    state: await seal(service.name, state, "10m"),
    code_challenge: await oauth.calculatePKCECodeChallenge(verifier),
    code_challenge_method: "S256",
    ...more,
  }).href;
}

/** Somebody comes back from there. Only who left may arrive: else one could be given the account of another. */
export async function arrived(visit: Visit, search: URLSearchParams): Promise<string> {
  const { service, who } = visit;
  const expectedState = search.get("state") ?? "";
  const state = await open<State>(service.name, expectedState);
  if (state?.who !== who)
    throw fail("refused", "This took too long, or somebody else began it. Link it again.", 403);
  if (search.has("error")) return state.back;
  const { back, owner, verifier: pkceCodeVerifier } = state;
  const here = new URL(`${backTo(service)}?${search}`);
  const got = await oauth
    .authorizationCodeGrant(configOf(service), here, { pkceCodeVerifier, expectedState })
    .catch(() => {
      throw fail("refused", `${service.title} didn't accept this. Link it again.`, 422);
    });
  await linkWith({ ...visit, owner }, keysOf(got));
  return back;
}

/** Links an account, once its keys have shown that they open it. */
export async function linkWith({ service, who, owner }: Visit, keys: Got): Promise<void> {
  const { name, title, account } = service;
  const about = { by: who, account: title, number: "" };
  if (account) {
    const answer = await send(service, keys, { question: `GET ${account.get}` as Question });
    if (!answer.ok) throw fail("refused", `${title} doesn't let us in with this.`, 422);
    const me = await answer.json();
    Object.assign(about, { account: account.name(me), number: account.id?.(me) ?? "" });
  }
  const { machine } = home();
  const { id } = await machine.start(note, { service: name, owner, title, about }, { who: null });
  const { output, trouble } = await machine.settled(id);
  if (!output) throw fail("refused", trouble ?? "It wasn't linked.", 500);
  await keep(output as string, keys);
}

/** Ends it over there too, when the service has a way. */
export async function revoke({ service, keys: { access, refresh } }: Link): Promise<void> {
  if ("key" in service.link || !service.link.revoke) return;
  await oauth.tokenRevocation(configOf(service), refresh ?? access).catch(() => {});
}
