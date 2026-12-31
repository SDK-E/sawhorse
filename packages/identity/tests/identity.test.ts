import { execFileSync, spawn, type ChildProcess } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
// The way of another program, by a library that knows nothing of us.
import * as oidc from "openid-client";
import { afterAll, beforeAll, expect, test, vi } from "vitest";
import { identity } from "../src/index.ts";

const OURS = join(import.meta.dirname, "..");
const PORT = "4784";
const url = `http://localhost:${PORT}`;
const project = mkdtempSync(join(tmpdir(), "identity-"));
let running: ChildProcess;

const WIKI = "http://localhost:4999/callback";
beforeAll(async () => {
  const tsc = createRequire(import.meta.resolve("@sdk-e/sawhorse-maker/package.json"));
  const compiler = join(dirname(tsc.resolve("typescript/package.json")), "bin/tsc");
  execFileSync(process.execPath, [compiler, "-p", "tsconfig.build.json"], { cwd: OURS });
  const files = {
    "package.json": `{ "type": "module" }`,
    "sawhorse.config.ts": `import { identity } from "@sdk-e/sawhorse-identity";
import { config } from "sawhorse";
export default config({ name: "Mill", auth: { roles: { admin: ["ana@example.test"] } }, languages: ["en", "fr"], addOns: [identity({
  wiki: { name: "Wiki", back: ["${WIKI}"] },
  till: { name: "Till", back: ["${WIKI}"], ours: true },
  phone: { name: "Phone", back: ["mill:/back"], ours: true, app: true },
})] });`,
    "src/pages/index.tsx": `export default () => <b>The mill</b>;`,
  };
  mkdirSync(join(project, "src/pages"), { recursive: true });
  for (const [file, text] of Object.entries(files)) writeFileSync(join(project, file), text);
  mkdirSync(join(project, "node_modules/@sdk-e"), { recursive: true });
  symlinkSync(OURS, join(project, "node_modules/@sdk-e/sawhorse-identity"));
  for (const name of ["sawhorse", "react", "react-dom"])
    symlinkSync(join(OURS, "node_modules", name), join(project, "node_modules", name));
  const cli = join(OURS, "node_modules/sawhorse/dist/cli.js");
  running = spawn(process.execPath, [cli, "dev", "--port", PORT], { cwd: project });
  await vi.waitUntil(() => fetch(url).catch(() => null), { timeout: 40_000, interval: 200 });
}, 60_000);
afterAll(() => {
  running.kill("SIGKILL");
  rmSync(project, { recursive: true, force: true });
});

/** A browser without a window. It keeps its cookies and says where it is led. */
function browser() {
  const jar = new Map<string, string>();
  const go = async (path: string, body?: object) => {
    const answer = await fetch(new URL(path, url), {
      redirect: "manual",
      headers: {
        cookie: [...jar].map((one) => one.join("=")).join("; "),
        ...(body && { origin: url, "content-type": "application/json" }),
      },
      ...(body && { method: "POST", body: JSON.stringify(body) }),
    });
    for (const line of answer.headers.getSetCookie()) {
      const [, name, value] = /^([^=]+)=([^;]*)/.exec(line)!;
      if (/max-age=0/i.test(line)) jar.delete(name!);
      else jar.set(name!, value!);
    }
    return answer;
  };
  const signIn = async (email: string) => {
    await go("/api/auth/email-otp/send-verification-otp", { email, type: "sign-in" });
    const { mails } = await (await go("/_dev/all")).json();
    const otp = mails.map((one: string) => one.split(`Mail to ${email}: `)[1]?.slice(0, 6));
    await go("/api/auth/sign-in/email-otp", { email, otp: otp.find(Boolean) });
  };
  // A browser that opens a page is sent on. `fetch` only hears where to.
  const leadsTo = async (path: string): Promise<string> => {
    const answer = await go(path);
    return answer.headers.get("location") ?? (await answer.json()).url;
  };
  return { go, signIn, leadsTo };
}

/** What a program does first: it reads where everything is. */
const programOf = (id: string, secret?: string) =>
  oidc.discovery(new URL(`${url}/api/auth`), id, secret, secret ? undefined : oidc.None(), {
    execute: [oidc.allowInsecureRequests],
  });

/** Sends somebody there, and gives where they come out and what the program needs afterwards. */
async function begin(config: oidc.Configuration, more: Record<string, string> = {}) {
  const verifier = oidc.randomPKCECodeVerifier();
  const state = oidc.randomState();
  const nonce = oidc.randomNonce();
  const address = oidc.buildAuthorizationUrl(config, {
    redirect_uri: WIKI,
    scope: "openid profile email roles offline_access",
    code_challenge: await oidc.calculatePKCECodeChallenge(verifier),
    code_challenge_method: "S256",
    state,
    nonce,
    ...more,
  });
  const checks = { pkceCodeVerifier: verifier, expectedState: state, expectedNonce: nonce };
  return { path: address.href.slice(url.length), checks };
}

test("a program of one's own learns who it is, without a question", async () => {
  const ana = browser();
  await ana.signIn("ana@example.test");
  const till = await programOf("till", "secret");
  const { path, checks } = await begin(till);
  const back = await ana.leadsTo(path);
  expect(back).toContain(`${WIKI}?code=`);
  const tokens = await oidc.authorizationCodeGrant(till, new URL(back), checks);
  const { sub, email, roles } = tokens.claims()!;
  expect({ email, roles }).toEqual({ email: "ana@example.test", roles: ["user", "admin"] });
  expect(await oidc.fetchUserInfo(till, tokens.access_token, sub)).toMatchObject({ roles });
  const later = await oidc.refreshTokenGrant(till, tokens.refresh_token!);
  expect(later.claims()?.sub).toBe(sub);
  // A code works once, and only with the secret.
  await expect(oidc.authorizationCodeGrant(till, new URL(back), checks)).rejects.toThrow();
  const thief = await programOf("till", "guessed");
  const next = await begin(thief);
  const stolen = new URL(await ana.leadsTo(next.path));
  await expect(oidc.authorizationCodeGrant(thief, stolen, next.checks)).rejects.toMatchObject({
    status: 401,
  });
  // What programs were told keeps nobody from closing the account.
  expect((await ana.go("/api/auth/forget-me", {})).status).toBe(200);
  await expect(oidc.refreshTokenGrant(till, later.refresh_token!)).rejects.toThrow();
}, 60_000);

test("a program from outside asks first, and who isn't signed in does that before", async () => {
  const wiki = await programOf("wiki", "secret");
  const bo = browser();
  const { path, checks } = await begin(wiki, { prompt: "login" });
  const first = await bo.leadsTo(path);
  const page = await bo.leadsTo(first);
  expect(page).toMatch(/^\/sign-in\?back=%2Fapi%2Fauth%2Foauth2%2Fauthorize/);
  await bo.signIn("bo@example.test");
  const back = new URL(page, url).searchParams.get("back")!;
  const allow = await bo.leadsTo(back);
  expect(allow).toMatch(/^\/allow\?/);
  expect((await bo.go(allow)).status).toBe(200);
  const answer = async (accept: boolean, query = allow.split("?")[1]!) => {
    const said = await bo.go("/api/auth/oauth2/consent", { accept, oauth_query: query });
    return (await said.json()) as { url: string; error?: unknown };
  };
  expect((await answer(false)).url).toContain("error=access_denied");
  expect((await answer(true, allow.split("?")[1]!.replace("email+", ""))).url).toBeUndefined();
  const { url: there } = await answer(true);
  const tokens = await oidc.authorizationCodeGrant(wiki, new URL(there), checks);
  expect(tokens.claims()?.["email"]).toBe("bo@example.test");
  // Once said, it isn't asked again. Another address gets nobody.
  const next = await begin(wiki);
  expect(await bo.leadsTo(next.path)).toContain(`${WIKI}?code=`);
  const elsewhere = await begin(wiki, { redirect_uri: "https://evil.example/callback" });
  expect(await bo.leadsTo(elsewhere.path)).not.toContain("evil.example/callback");

  // Locked out here is locked out there.
  const ana = browser();
  await ana.signIn("ana@example.test");
  const { sub: userId } = tokens.claims()!;
  await oidc.refreshTokenGrant(wiki, tokens.refresh_token!);
  expect((await ana.go("/api/auth/admin/ban-user", { userId })).status).toBe(200);
  await expect(oidc.refreshTokenGrant(wiki, tokens.refresh_token!)).rejects.toThrow();
  await expect(oidc.fetchUserInfo(wiki, tokens.access_token, userId)).rejects.toThrow();
}, 60_000);

test("every sentence is there in every language", () => {
  const { words = "" } = identity({});
  const [first, ...others] = ["fr", "es", "de", "ar"].map((language) =>
    Object.keys(JSON.parse(readFileSync(join(words, `${language}.json`), "utf8"))).toSorted(),
  );
  for (const one of others) expect(one).toEqual(first);
});
