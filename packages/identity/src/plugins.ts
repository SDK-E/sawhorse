import { createHash } from "node:crypto";
import { oauthProvider, verifyOAuthQueryParams } from "@better-auth/oauth-provider";
import type { AuthContext, BetterAuthPlugin, User } from "better-auth";
import { APIError, createAuthEndpoint, getSessionFromCtx } from "better-auth/api";
import { deleteSessionCookie } from "better-auth/cookies";
import { jwt } from "better-auth/plugins/jwt";
import { secretOf, type Program } from "./identity.ts";

type Programs = Readonly<Record<string, Program>>;
const SCOPES = ["openid", "profile", "email", "roles", "offline_access"];

const hash = (secret: string): string => createHash("sha256").update(secret).digest("base64url");

type Asked = { user?: User | null | undefined; scopes: string[] };
type More = { role?: string | null; banned?: boolean | null };
/** The roles, for a program that asked for them. Fails for somebody who is locked out here, so the program can't go on for them either. */
function claims({ user, scopes }: Asked) {
  const { role, banned } = (user ?? {}) as More;
  if (banned) throw new APIError("BAD_REQUEST", { error: "invalid_grant" });
  return scopes.includes("roles") ? { roles: role?.split(",") ?? ["user"] } : {};
}
/** What stands in the ID token. Many programs read nothing else, so name and address are in it too. */
const idClaims = ({ user, scopes }: Asked) => ({
  ...claims({ user, scopes }),
  ...(user && scopes.includes("profile") && { name: user.name, picture: user.image }),
  ...(user &&
    scopes.includes("email") && { email: user.email, email_verified: user.emailVerified }),
});

/** A program as Better Auth stores it. In development a secret that isn't set is `secret`; live, a missing one keeps the project from starting. */
function clientRecord(id: string, { name, back, ours = false, app = false }: Program) {
  const secret = process.env[secretOf(id)] ?? "secret";
  return {
    name,
    redirectUris: [...back],
    postLogoutRedirectUris: [...new Set(back.map((one) => new URL("/", one).href))],
    clientSecret: app ? null : hash(secret),
    tokenEndpointAuthMethod: app ? "none" : "client_secret_basic",
    applicationType: app ? "native" : null,
    requirePKCE: app, // who has a secret proves itself by that
    skipConsent: ours,
    enableEndSession: true,
    grantTypes: ["authorization_code", "refresh_token"],
    responseTypes: ["code"],
    disabled: false,
  };
}

/** Makes the stored programs match the configuration: new ones are added, changed ones updated, and those it no longer names are switched off. */
async function syncPrograms({ adapter }: AuthContext, programs: Programs): Promise<void> {
  const model = "oauthClient";
  await adapter.updateMany({
    model,
    where: [{ field: "clientId", operator: "not_in", value: Object.keys(programs) }],
    update: { disabled: true },
  });
  for (const [clientId, program] of Object.entries(programs)) {
    const where = [{ field: "clientId", value: clientId }];
    const update = { ...clientRecord(clientId, program), updatedAt: new Date() };
    if (await adapter.update({ model, where, update })) continue;
    const data = { ...update, clientId, createdAt: new Date() };
    // Another copy of the project may have been quicker.
    await adapter.create({ model, data }).catch(() => adapter.update({ model, where, update }));
  }
}

/** Sends somebody who has to sign in first to the project's own page, and from there back to the program's request. */
const signIn = createAuthEndpoint("/identity/sign-in", { method: "GET" }, async (ctx) => {
  const asked = new URL(ctx.request!.url).searchParams;
  if (!(await verifyOAuthQueryParams(asked.toString(), ctx.context.secret)))
    throw ctx.redirect("/sign-in");
  const known = await getSessionFromCtx(ctx);
  if (known) {
    // The program wants them to show once more who they are.
    await ctx.context.internalAdapter.deleteSession(known.session.token);
    deleteSessionCookie(ctx);
  }
  const prompt = asked
    .get("prompt")
    ?.replaceAll(/\b(?:login|create)\b/g, "")
    .trim();
  const more = [...asked].filter(([name]) => !/^(?:sig|exp|prompt|max_age|ba_.*)$/.test(name));
  const again = new URLSearchParams([...more, ...(prompt ? [["prompt", prompt]] : [])]);
  const back = `${new URL(ctx.context.baseURL).pathname}/oauth2/authorize?${again}`;
  throw ctx.redirect(`/sign-in?back=${encodeURIComponent(back)}`);
});

/** Some programs send their secret in the header, others in the form. Better Auth accepts one way for each program, so we move it from the form to the header. */
async function moveSecretToHeader(request: Request): Promise<{ request: Request } | undefined> {
  if (!/\/oauth2\/(?:token|revoke|introspect)$/.test(new URL(request.url).pathname))
    return undefined;
  const form = new URLSearchParams(await request.clone().text());
  const said = [form.get("client_id"), form.get("client_secret")];
  if (!said[1] || request.headers.has("authorization")) return undefined;
  form.delete("client_secret");
  const headers = new Headers(request.headers);
  headers.delete("content-length");
  headers.set(
    "authorization",
    `Basic ${btoa(said.map((one) => encodeURIComponent(one ?? "")).join(":"))}`,
  );
  return { request: new Request(request.url, { method: "POST", headers, body: form }) };
}

/** The plugins of Better Auth that make a project an OpenID Connect provider. */
export const pluginsFor = (programs: Programs, url: string): BetterAuthPlugin[] => [
  jwt({ disableSettingJwtHeader: true, jwt: { issuer: `${url}/api/auth` } }),
  oauthProvider({
    loginPage: "/api/auth/identity/sign-in",
    consentPage: "/allow",
    scopes: SCOPES,
    storeClientSecret: { hash },
    clientPrivileges: () => false, // the configuration says which there are
    customIdTokenClaims: idClaims,
    customUserInfoClaims: claims,
    customAccessTokenClaims: ({ user, scopes }) => (claims({ user, scopes }), {}),
  }),
  {
    id: "identity",
    init: (ctx) => syncPrograms(ctx, programs),
    onRequest: moveSecretToHeader,
    endpoints: { identitySignIn: signIn },
  },
];
