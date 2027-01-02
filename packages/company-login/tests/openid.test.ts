import { createSign, generateKeyPairSync } from "node:crypto";
import dns from "node:dns/promises";
import { syncBuiltinESMExports } from "node:module";
import { DatabaseSync } from "node:sqlite";
import { betterAuth } from "better-auth";
import { getMigrations } from "better-auth/db/migration";
import { organization } from "better-auth/plugins/organization";
import { beforeAll, beforeEach, expect, test, vi } from "vitest";
import { plugins } from "../src/plugins.ts";

const url = "https://mill.test";
const IDP = "https://id.acme.test";
const { publicKey, privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
/** What the login of the company says next, and where its server stands. */
const idp = { email: "ben@acme.test", address: "93.184.216.34", tokens: `${IDP}/token` };
const asked: string[] = [];
const part = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");
function idToken() {
  const now = Math.floor(Date.now() / 1000);
  const claims = {
    iss: IDP,
    aud: "mill",
    sub: idp.email,
    email: idp.email,
    name: "Ben",
    iat: now,
    exp: now + 60,
  };
  const text = `${part({ alg: "RS256", kid: "one" })}.${part(claims)}`;
  return `${text}.${createSign("sha256").update(text).sign(privateKey, "base64url")}`;
}
const answers: Record<string, () => object> = {
  "/.well-known/openid-configuration": () => ({
    issuer: IDP,
    authorization_endpoint: `${IDP}/go`,
    token_endpoint: idp.tokens,
    jwks_uri: `${IDP}/keys`,
    token_endpoint_auth_methods_supported: ["client_secret_post"],
  }),
  "/keys": () => ({
    keys: [{ ...publicKey.export({ format: "jwk" }), kid: "one", alg: "RS256", use: "sig" }],
  }),
  "/token": () => ({ access_token: "a", token_type: "Bearer", id_token: idToken() }),
};
vi.stubGlobal("fetch", async (what: string | URL | Request) => {
  const to = new URL(what instanceof Request ? what.url : what);
  asked.push(to.href);
  const answer = to.origin === IDP && answers[to.pathname];
  return answer ? Response.json(answer()) : new Response("nothing", { status: 404 });
});
const proof = { text: "nothing" };
vi.spyOn(dns, "resolveTxt").mockImplementation(async () => [[proof.text]]);
vi.spyOn(dns, "lookup").mockImplementation((async () => [
  { address: idp.address, family: 4 },
]) as never);
syncBuiltinESMExports();

const database = new DatabaseSync(":memory:");
const auth = betterAuth({
  baseURL: url,
  secret: "a secret for tests that is long enough",
  database,
  emailAndPassword: { enabled: true },
  logger: { disabled: true },
  rateLimit: { enabled: false },
  plugins: [organization(), ...plugins()],
});
/** Without a window: it keeps its cookies. */
function visitor() {
  const jar = new Map<string, string>();
  return async (path: string, body?: object) => {
    const cookie = [...jar].map((one) => one.join("=")).join("; ");
    const headers = { cookie, origin: url, "content-type": "application/json" };
    const answer = await auth.handler(
      new Request(`${url}/api/auth/${path}`, {
        headers,
        ...(body && { method: "POST", body: JSON.stringify(body) }),
      }),
    );
    for (const line of answer.headers.getSetCookie()) {
      const [, name = "", value = ""] = /^([^=]+)=([^;]*)/.exec(line) ?? [];
      jar.set(name, value);
    }
    const text = await answer.text();
    return {
      status: answer.status,
      to: answer.headers.get("location"),
      said: text && JSON.parse(text),
    };
  };
}
const ann = visitor();
const given = (more = {}) => ({
  providerId: "acme",
  issuer: IDP,
  domain: "acme.test",
  oidcConfig: { clientId: "mill", clientSecret: "secret" },
  ...more,
});
beforeAll(async () => {
  await (await getMigrations(auth.options)).runMigrations();
  await ann("sign-up/email", { email: "ann@acme.test", password: "a long password", name: "Ann" });
  database.exec("update user set emailVerified = 1"); // as after the code by mail
  await ann("organization/create", { name: "Acme", slug: "acme" });
});
beforeEach(() => {
  asked.length = 0;
  Object.assign(idp, { email: "ben@acme.test", address: "93.184.216.34", tokens: `${IDP}/token` });
});

const refused = async (more: object = {}, who = ann) =>
  (await who("sso/register", given(more))).status;
test("the server never looks around in its own network", async () => {
  expect(await refused({}, visitor())).toBe(401);
  for (const issuer of [
    "http://id.acme.test",
    "https://127.0.0.1",
    "https://localhost",
    "https://[::1]",
    "https://10.0.0.4",
    "https://169.254.169.254",
    "nonsense",
  ])
    expect(await refused({ issuer }), issuer).toBe(400);
  idp.address = "10.0.0.4";
  expect(await refused()).toBe(400);
  expect(asked).toEqual([]);
  idp.address = "93.184.216.34";
  for (const tokens of ["http://id.acme.test/token", "https://127.0.0.1/token"]) {
    idp.tokens = tokens;
    expect(await refused(), tokens).toBe(400);
  }
});

test("somebody of the company comes in with OpenID Connect, and only with an address of theirs", async () => {
  const [acme] = (await ann("organization/list")).said;
  expect((await ann("sso/register", given({ organizationId: acme.id }))).status).toBe(200);
  const { said } = await ann("sso/request-domain-verification", { providerId: "acme" });
  proof.text = said.domainVerificationToken;
  expect((await ann("sso/verify-domain", { providerId: "acme" })).status).toBe(204);
  const enter = async (who = visitor()) => {
    const { url: there } = (
      await who("sign-in/sso", { email: "ben@acme.test", callbackURL: "/tools" })
    ).said;
    expect(there).toContain(`${IDP}/go?`);
    const state = new URL(there).searchParams.get("state")!;
    const { to } = await who(`sso/callback/acme?code=one&state=${encodeURIComponent(state)}`);
    return {
      to,
      email: (await who("get-session")).said?.user?.email,
      places: (await who("organization/list")).said,
    };
  };
  expect(await enter()).toMatchObject({
    to: "/tools",
    email: "ben@acme.test",
    places: [{ name: "Acme" }],
  });
  idp.email = "ann@acme.test";
  expect(await enter()).toMatchObject({ to: "/tools", email: "ann@acme.test" });
  await visitor()("sign-up/email", {
    email: "eve@acme.test",
    password: "a long password",
    name: "Eve",
  });
  idp.email = "eve@acme.test"; // whoever opened this account never showed that the address is theirs
  expect((await enter()).email).toBeUndefined();
  idp.email = "zoe@other.test";
  expect((await enter()).email).toBeUndefined();
});
