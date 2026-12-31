import { join } from "node:path";
import type { AddOn } from "sawhorse";

/** Another program whose people sign in with this project. */
export interface Program {
  /** What people read when they are asked: `"Wiki"`. */
  name: string;
  /** Where it takes people back to after signing in, its "redirect URIs": `["https://wiki.example/callback"]`. */
  back: readonly string[];
  /** One of your own programs: people aren't asked whether it may know who they are. */
  ours?: boolean;
  /** An app on a phone or a computer. It can't keep a secret, so it has none. */
  app?: boolean;
}

/** The setting that holds the secret of a program: `IDENTITY_WIKI_SECRET`. */
export const secretOf = (id: string): string =>
  `IDENTITY_${id.toUpperCase().replaceAll(/\W/g, "_")}_SECRET`;

/** Makes the project the login of these programs, each under the id it says: `{ wiki: { name, back } }`. */
export const identity = (programs: Readonly<Record<string, Program>>): AddOn => ({
  name: "identity",
  settings: [
    "APP_URL",
    ...Object.keys(programs)
      .filter((id) => !programs[id]!.app)
      .map(secretOf),
  ],
  pages: { "/allow": "@sdk-e/sawhorse-identity/pages/allow" },
  framed: true,
  words: join(import.meta.dirname, "../words"),
  auth: async ({ url }) => (await import("./plugins.ts")).pluginsFor(programs, url),
  begin: () => ({}),
});
