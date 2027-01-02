import { SawhorseError } from "@sdk-e/sawhorse-core";
import { admin } from "better-auth/plugins/admin";
import { emailOTP } from "better-auth/plugins/email-otp";
import type { PeopleOptions, Plugins } from "./auth.ts";
import { mayCome } from "./only.ts";
import { hasPasskeys, limitsOf, type AuthConfig } from "./config.ts";

/** A name in a mail is a name, and not a letter of its own. */
const short = (name: string): string => name.replace(/\s+/g, " ").trim().slice(0, 60);

/** Numbers and no functions: its lists only go by a number, and would stop at 100. */
const sizeOf = (auth: AuthConfig) => {
  const { members, invitations } = limitsOf(auth);
  return { membershipLimit: members, invitationLimit: invitations };
};

type Words = readonly [subject: string, text: string];
const codeFor = (name: string, otp: string): Words => [
  `${otp} is your code for ${name}`,
  `Your code for ${name} is ${otp}. It works for 5 minutes. If you didn't ask for it, do nothing.`,
];
/** Who may not come in reads it in the mail. The page says the same to everybody, or strangers could find out who is in. */
const notIn = (name: string): Words => [
  `You can't sign in to ${name} with this address`,
  `This address may not come in to ${name}. Take the one they know you by, or ask whoever runs it. If you didn't try to sign in, do nothing.`,
];

/** The plugins of Better Auth that this project uses. The others aren't even loaded. */
export async function pluginsOf(given: PeopleOptions): Promise<Plugins> {
  const { name, auth = {}, mail, dev = false, say = (text) => text } = given;
  const send = async (to: string, subject: string, text: string, by?: Headers): Promise<void> => {
    if (!mail) throw new SawhorseError("not_configured", "Nobody here can send a mail yet.");
    await mail({ to, subject: say(subject, by), text: say(text, by) });
  };
  const code = emailOTP({
    storeOTP: "hashed",
    rateLimit: { window: 60, max: 20 },
    sendVerificationOTP: async ({ email, otp }, asked) => {
      const words = (await mayCome(given.machine, auth, email)) ? codeFor(name, otp) : notIn(name);
      await send(email, ...words, asked?.request?.headers);
    },
  });
  const found: Plugins = [
    code,
    admin(),
    ...(auth.more?.plugins ?? []),
    ...((await given.plugins?.()) ?? []),
  ];
  if (auth.apiKeys) {
    const { apiKey } = await import("@better-auth/api-key");
    found.push(apiKey({ enableMetadata: true, requireName: true, rateLimit: { enabled: false } }));
  }
  if (hasPasskeys(auth, dev)) {
    const { passkey } = await import("@better-auth/passkey");
    found.push(passkey({ rpName: name }));
  }
  if (auth.organizations) {
    const { organization } = await import("better-auth/plugins/organization");
    found.push(
      organization({
        requireEmailVerificationOnInvitation: true,
        ...sizeOf(auth),
        sendInvitationEmail: ({ id, email, inviter: { user }, organization: where }, asked) =>
          send(
            email,
            `${short(user.name || user.email)} invites you to ${short(where.name)}`,
            `Come in here: ${new URL(`/sign-in?invitation=${id}`, asked!.url)}`,
            asked!.headers,
          ),
      }),
    );
  }
  return found;
}
