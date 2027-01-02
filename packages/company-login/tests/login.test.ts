import { execFileSync } from "node:child_process";
import dns from "node:dns/promises";
import { mkdtempSync, readFileSync } from "node:fs";
import { syncBuiltinESMExports } from "node:module";
import { DatabaseSync } from "node:sqlite";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { betterAuth } from "better-auth";
import { getMigrations } from "better-auth/db/migration";
import { organization } from "better-auth/plugins/organization";
import * as saml from "samlify";
import { beforeAll, expect, test, vi } from "vitest";
import { plugins } from "../src/plugins.ts";

const records = new Map<string, string>();
vi.spyOn(dns, "resolveTxt").mockImplementation(async (name) => [[records.get(name) ?? "nothing"]]);
syncBuiltinESMExports();

const url = "https://mill.test";
const auth = betterAuth({
  baseURL: url,
  secret: "a secret for tests that is long enough",
  database: new DatabaseSync(":memory:"),
  emailAndPassword: { enabled: true },
  logger: { disabled: true },
  rateLimit: { enabled: false },
  plugins: [organization(), ...plugins()],
});

const ACS = `${url}/api/auth/sso/saml2/sp/acs/acme`;
/** A certificate and its key, as the login of a company has. */
function pair() {
  const at = mkdtempSync(join(tmpdir(), "idp-"));
  execFileSync(
    "openssl",
    [
      "req",
      "-x509",
      "-newkey",
      "rsa:2048",
      "-nodes",
      "-days",
      "9",
      "-subj",
      "/CN=idp",
      "-keyout",
      `${at}/key`,
      "-out",
      `${at}/cert`,
    ],
    { stdio: "ignore" },
  );
  return { key: readFileSync(`${at}/key`, "utf8"), cert: readFileSync(`${at}/cert`, "utf8") };
}
saml.setSchemaValidator({ validate: async () => "ok" });
const IDP = "https://login.acme.test";
const idpOf = ({ key, cert }: { key: string; cert: string }) =>
  saml.IdentityProvider({
    entityID: IDP,
    signingCert: cert,
    privateKey: key,
    requestSignatureAlgorithm: "http://www.w3.org/2001/04/xmldsig-more#rsa-sha256",
    nameIDFormat: ["urn:oasis:names:tc:SAML:1.1:nameid-format:emailAddress"],
    singleSignOnService: [
      { Binding: saml.Constants.namespace.binding.redirect, Location: `${IDP}/sso` },
    ],
    loginResponseTemplate: {
      context: saml.SamlLib.defaultLoginResponseTemplate.context,
      attributes: [],
    },
  });
const acme = idpOf(pair());

/** Without a window: it keeps its cookies. */
function visitor() {
  const jar = new Map<string, string>();
  const go = async (path: string, body?: object | URLSearchParams) => {
    const form = body instanceof URLSearchParams;
    const headers = {
      cookie: [...jar].map((one) => one.join("=")).join("; "),
      origin: form ? IDP : url,
      ...(body && {
        "content-type": form ? "application/x-www-form-urlencoded" : "application/json",
      }),
    };
    const answer = await auth.handler(
      new Request(new URL(path, url), {
        headers,
        ...(body && { method: "POST", body: form ? body.toString() : JSON.stringify(body) }),
      }),
    );
    for (const line of answer.headers.getSetCookie()) {
      const [, name = "", value = ""] = /^([^=]+)=([^;]*)/.exec(line) ?? [];
      if (value && !/max-age=0/i.test(line)) jar.set(name, value);
      else jar.delete(name);
    }
    return answer;
  };
  const api = async (path: string, body?: object) => {
    const answer = await go(`/api/auth/${path}`, body);
    const text = await answer.text();
    return { status: answer.status, ...(text && { said: JSON.parse(text) }) };
  };
  return { go, api };
}
type Visitor = ReturnType<typeof visitor>;

/** Asks for the login of the company, as the page does. Gives what the company's login needs for its answer. */
async function ask(who: Visitor, email = "ben@acme.test", callbackURL = "/tools") {
  const { said } = await who.api("sign-in/sso", { email, callbackURL });
  const { searchParams } = new URL(said.url);
  const { inflateRawSync } = await import("node:zlib");
  const xml = inflateRawSync(Buffer.from(searchParams.get("SAMLRequest")!, "base64")).toString();
  return { id: / ID="([^"]+)"/.exec(xml)![1]!, state: searchParams.get("RelayState") ?? "" };
}
interface Said {
  id: string;
  state: string;
  email?: string;
  by?: typeof acme;
  audience?: string;
  until?: number;
  to?: string;
}
/** What the company's login answers, signed. */
async function answerOf({
  id,
  email = "ben@acme.test",
  by = acme,
  audience = url,
  until = 300_000,
  to = ACS,
}: Said) {
  const sp = saml.ServiceProvider({
    entityID: url,
    wantAssertionsSigned: true,
    assertionConsumerService: [{ Binding: saml.Constants.namespace.binding.post, Location: to }],
  });
  const now = Date.now();
  const said = await by.createLoginResponse(
    sp,
    { extract: { request: { id } } },
    "post",
    { email },
    (template: string) => {
      const values: Record<string, string> = {
        ID: `_${crypto.randomUUID()}`,
        AssertionID: `_${crypto.randomUUID()}`,
        Destination: to,
        SubjectRecipient: to,
        AssertionConsumerServiceURL: to,
        Audience: audience,
        EntityID: audience,
        Issuer: IDP,
        InResponseTo: id,
        NameID: email,
        NameIDFormat: "urn:oasis:names:tc:SAML:1.1:nameid-format:emailAddress",
        StatusCode: saml.Constants.StatusCode.Success,
        IssueInstant: new Date(now).toISOString(),
        ConditionsNotBefore: new Date(now - 1000).toISOString(),
        ConditionsNotOnOrAfter: new Date(now + until).toISOString(),
        SubjectConfirmationDataNotOnOrAfter: new Date(now + until).toISOString(),
      };
      return { id: values["ID"]!, context: saml.SamlLib.replaceTagsByValue(template, values) };
    },
  );
  return said.context as string;
}
const hand = (who: Visitor, answer: string, state: string) =>
  who.go(new URL(ACS).pathname, new URLSearchParams({ SAMLResponse: answer, RelayState: state }));
const isIn = async (who: Visitor) =>
  (await who.api("get-session")).said?.user?.email as string | undefined;

const ann = visitor();
beforeAll(async () => {
  await (await getMigrations(auth.options)).runMigrations();
  await ann.api("sign-up/email", {
    email: "ann@acme.test",
    password: "a long password",
    name: "Ann",
  });
  const { said } = await ann.api("organization/create", { name: "Acme", slug: "acme" });
  const made = await ann.api("sso/register", {
    providerId: "acme",
    issuer: url,
    domain: "acme.test",
    organizationId: said.id,
    samlConfig: {
      issuer: url,
      entryPoint: `${IDP}/sso`,
      wantAssertionsSigned: true,
      idpMetadata: { metadata: acme.getMetadata() },
    },
  });
  expect(made.status).toBe(200);
});

test("nobody gets in before the domain is proven", async () => {
  const { status } = await visitor().api("sign-in/sso", {
    email: "ben@acme.test",
    callbackURL: "/",
  });
  expect(status).toBe(401);
  const { said } = await ann.api("sso/request-domain-verification", { providerId: "acme" });
  expect((await ann.api("sso/verify-domain", { providerId: "acme" })).status).toBe(502);
  for (const host of ["_sawhorse-acme", "sawhorse-acme"])
    records.set(`${host}.acme.test`, said.domainVerificationToken);
  expect((await ann.api("sso/verify-domain", { providerId: "acme" })).status).toBe(204);
});

test("somebody of the company comes in, belongs to it, and lands where they wanted", async () => {
  const ben = visitor();
  const { id, state } = await ask(ben);
  const answer = await hand(ben, await answerOf({ id, state }), state);
  expect([answer.status, answer.headers.get("location")]).toEqual([302, "/tools"]);
  expect(await isIn(ben)).toBe("ben@acme.test");
  const { said } = await ben.api("organization/list");
  expect(said).toMatchObject([{ name: "Acme" }]);
});

const text = (answer: string) => Buffer.from(answer, "base64").toString();
const packed = (xml: string) => Buffer.from(xml).toString("base64");
const good = async (said: Said) => answerOf(said);
test("no forged answer gets in", async () => {
  const other = idpOf(pair());
  const tries: Record<string, (said: Said) => Promise<string>> = {
    "as it should be": good,
    "signed by somebody else": (said) => good({ ...said, by: other }),
    "without a signature": async (said) =>
      packed(text(await good(said)).replaceAll(/<ds:Signature.*?<\/ds:Signature>/gs, "")),
    "changed after it was signed": async (said) =>
      packed(text(await good(said)).replaceAll("ben@acme.test", "ann@acme.test")),
    "a comment in the name": async (said) =>
      packed(
        text(await good({ ...said, email: "ann@acme.test.eve.test" })).replaceAll(
          "ann@acme.test.eve.test",
          "ann@acme.test<!---->.eve.test",
        ),
      ),
    "wrapped: a false one before the signed one": async (said) => {
      const xml = text(await good(said));
      const [signed] = /<saml:Assertion.*<\/saml:Assertion>/s.exec(xml)!;
      const forged = signed
        .replaceAll(/<ds:Signature.*?<\/ds:Signature>/gs, "")
        .replaceAll("ben@acme.test", "ann@acme.test")
        .replace(/ ID="[^"]+"/, ' ID="_forged"');
      return packed(xml.replace(signed, forged + signed));
    },
    "for another program": (said) => good({ ...said, audience: "https://other.test" }),
    "sent to another address": (said) => good({ ...said, to: "https://other.test/acs" }),
    "too old": (said) => good({ ...said, until: -3_600_000 }),
    "to a question nobody asked": (said) => good({ ...said, id: "_unknown" }),
    "for an address of another company": (said) => good({ ...said, email: "zoe@other.test" }),
    "for an address below theirs": (said) => good({ ...said, email: "zoe@sub.acme.test" }),
    "an entity that reads a file": async (said) =>
      packed(
        `<!DOCTYPE a [<!ENTITY x SYSTEM "file:///etc/passwd">]>${text(await good(said)).replaceAll("ben@acme.test", "&x;")}`,
      ),
  };
  const got: Record<string, unknown> = {};
  for (const [name, forge] of Object.entries(tries)) {
    const eve = visitor();
    const { id, state } = await ask(eve);
    const answer = await hand(eve, await forge({ id, state }), state);
    got[name] = (await isIn(eve)) ?? "outside";
    expect(answer.status, name).toBeGreaterThanOrEqual(302);
  }
  const { "as it should be": right, ...forged } = got;
  expect(right).toBe("ben@acme.test");
  expect(new Set(Object.values(forged)), JSON.stringify(forged)).toEqual(new Set(["outside"]));
});

test("an answer counts once, only for whoever asked, and leads nowhere else", async () => {
  const ben = visitor();
  const { id, state } = await ask(ben);
  const answer = await answerOf({ id, state });
  const thief = visitor();
  await hand(thief, answer, state);
  expect(await isIn(thief)).toBeUndefined();
  await hand(ben, answer, state);
  const again = visitor();
  const asked = await ask(again);
  await hand(again, answer, asked.state);
  expect(await isIn(again)).toBeUndefined();
  const led = visitor();
  const away = await ask(led, "ben@acme.test", "https://eve.test/");
  const end = await hand(led, await answerOf(away), away.state);
  expect(end.headers.get("location")).not.toContain("eve.test");
});

test("only who runs the organization sets its login up, and nobody reads its secrets", async () => {
  const ben = visitor();
  const { id, state } = await ask(ben);
  await hand(ben, await answerOf({ id, state }), state);
  const [{ id: organizationId }] = (await ben.api("organization/list")).said;
  const given = {
    providerId: "mine",
    issuer: url,
    domain: "mine.test",
    samlConfig: {
      issuer: url,
      entryPoint: `${IDP}/sso`,
      idpMetadata: { metadata: acme.getMetadata() },
    },
  };
  expect((await ben.api("sso/register", { ...given, organizationId })).status).toBe(403);
  expect(
    (await ben.api("sso/delete-provider", { providerId: "acme" })).status,
  ).toBeGreaterThanOrEqual(403);
  expect((await visitor().api("sso/register", given)).status).toBe(401);
});

test("a company may ask that its people come in by its login only, and its owners are never shut out", async () => {
  const secret = { password: "a long password", name: "x" };
  const byPassword = async (email: string) => {
    const who = visitor();
    const { status, said } = await who.api("sign-in/email", { email, ...secret });
    return { who, status, code: said?.code };
  };
  const [cleo, dan] = [visitor(), visitor()];
  await cleo.api("sign-up/email", { email: "Cleo@acme.test", ...secret });
  await dan.api("sign-up/email", { email: "dan@mill.test", ...secret });
  const on = { providerId: "acme", required: true };
  expect((await cleo.api("sso/require", on)).status).toBe(403);
  expect((await visitor().api("sso/require", on)).status).toBe(401);
  expect(await isIn(cleo)).toBe("cleo@acme.test");

  expect((await ann.api("sso/require", on)).said).toEqual({ required: true });
  expect((await ann.api("sso/required?providerId=acme")).said).toEqual({ required: true });
  // Who was in by another way signs in once more; the owner and other companies stay.
  expect(await isIn(cleo)).toBeUndefined();
  expect([await isIn(ann), await isIn(dan)]).toEqual(["ann@acme.test", "dan@mill.test"]);
  expect(await byPassword("cleo@acme.test")).toMatchObject({
    status: 403,
    code: "COMPANY_LOGIN_ONLY",
  });
  expect((await byPassword("ann@acme.test")).status).toBe(200);
  expect((await byPassword("dan@mill.test")).status).toBe(200);

  const ben = visitor();
  const { id, state } = await ask(ben);
  await hand(ben, await answerOf({ id, state }), state);
  expect(await isIn(ben)).toBe("ben@acme.test");
  const away = await ben.api("change-email", { newEmail: "ben@home.test" });
  expect(away).toMatchObject({ status: 403, said: { code: "COMPANY_LOGIN_ONLY" } });

  await ann.api("sso/require", { ...on, required: false });
  expect((await byPassword("cleo@acme.test")).status).toBe(200);
});
