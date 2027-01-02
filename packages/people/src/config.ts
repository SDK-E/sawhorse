import { SawhorseError } from "@sdk-e/sawhorse-core";
import type { BetterAuthOptions } from "better-auth";

/** What one organization may have. */
export interface OrganizationLimits {
  /** Members at most: 10,000. */
  members?: number;
  /** Invitations that nobody has answered yet: 10,000. */
  invitations?: number;
  /** How many one person may send in an hour: 50. More mails than that look like misuse. */
  invitesPerHour?: number;
}
/** The numbers that count, with those nobody gave. */
export const limitsOf = ({ organizations }: AuthConfig): Required<OrganizationLimits> => ({
  members: 10_000,
  invitations: 10_000,
  invitesPerHour: 50,
  ...(typeof organizations === "object" && organizations),
});

/** `auth` in the project's configuration. All of it can be left out: signing in by mail is there. */
export interface AuthConfig {
  /** Accounts elsewhere that people may come in with: `["google", "github"]`. Their keys: GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET. */
  providers?: string[];
  /** False: nobody gets in without signing in. */
  guests?: boolean;
  /** Who may sign in: addresses, `"@school.example"` for everybody there, or a question of your own: `async (email) => Boolean(await member.first({ where: { email } }))`. It is asked with every visit, so whoever is taken off is out at once. Left out: everybody. */
  only?: readonly string[] | ((email: string) => boolean | Promise<boolean>);
  /** Whoever signs in and has no name yet is asked for one. */
  names?: boolean;
  /** People may open organizations and invite others. With numbers, when yours are smaller or larger. */
  organizations?: boolean | OrganizationLimits;
  /** Who has a role from the beginning: `{ admin: ["ana@workshop.example"] }`. Admins give roles to others. */
  roles?: Record<string, string[]>;
  /** People may make keys for other programs and agents, each for the actions it names. */
  apiKeys?: boolean;
  /** False: no signing in with a finger, a face or a key in the hand. It needs APP_URL once it is live. */
  passkeys?: boolean;
  /** Any other option of Better Auth, as its documentation has it. */
  more?: Omit<BetterAuthOptions, "secret" | "database" | "databaseHooks" | "hooks" | "advanced">;
}
/** A letter to one person. */
export interface Mail {
  to: string;
  subject: string;
  text: string;
}
/** Sends a mail. */
export type SendMail = (mail: Mail) => Promise<unknown> | unknown;

/** Whether people can use passkeys. A passkey only works at the address it was made for, so a live project needs APP_URL. */
export const hasPasskeys = ({ passkeys = true }: AuthConfig, dev: boolean): boolean =>
  passkeys && (dev || Boolean(process.env["APP_URL"]));

/** What the pages of an account have to show. */
export const waysOf = (auth: AuthConfig, dev: boolean) => ({
  names: Boolean(auth.names),
  organizations: Boolean(auth.organizations),
  apiKeys: Boolean(auth.apiKeys),
  passkeys: hasPasskeys(auth, dev),
});

type Keys = { clientId: string; clientSecret: string };
const keysOf = (provider: string) =>
  ["ID", "SECRET"].map((end) => `${provider.toUpperCase().replaceAll("-", "_")}_CLIENT_${end}`);

/** What is missing before everybody can sign in, each with its repair. */
export const missingForAuth = ({ providers = [] }: AuthConfig = {}): string[] =>
  providers.flatMap((one) =>
    keysOf(one)
      .filter((key) => !process.env[key])
      .map((key) => `${key} is missing. Signing in with ${one} needs it.`),
  );

/** The providers with their keys. In development one without keys is left out, live it is an error. */
export function providersOf(auth: AuthConfig, dev: boolean): Record<string, Keys> {
  const [missing] = missingForAuth(auth);
  if (missing && !dev) throw new SawhorseError("not_configured", missing);
  const found: Record<string, Keys> = {};
  for (const one of auth.providers ?? []) {
    const [clientId, clientSecret] = keysOf(one).map((key) => process.env[key]);
    if (clientId && clientSecret) found[one] = { clientId, clientSecret };
  }
  return found;
}
