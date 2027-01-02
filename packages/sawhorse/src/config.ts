import type { Models } from "@sdk-e/sawhorse-agents";
import type { Mail } from "@sdk-e/sawhorse-messages";
import type { AuthConfig } from "@sdk-e/sawhorse-people";
import type { AddOn } from "./add-ons.ts";
import type { FilesConfig } from "./files.ts";

/** The one configuration. All of it can be left out. */
export interface Config extends Models {
  /** What the project is called, as people read it in its mails and on its pages: `"Music room"`. */
  name?: string;
  port?: number;
  /** The languages, the usual one first: `["en", "fr", "ar"]`. Without it: English, and those in `src/words`. */
  languages?: readonly string[];
  /** Where the project lives: `"Europe/Paris"`. Jobs run by this clock, a day begins there, and the helpers on the server reckon with it. On a page everybody sees the hours of their own place. Without it: UTC. */
  timeZone?: string;
  /** Where the pages in these languages begin, when not all are: `["/shop"]`. The others stay in the usual one. Each place may have its own: `{ "/": ["en", "fr"], "/shop": ["en", "fr", "ar"] }`. */
  translated?: readonly string[] | Readonly<Record<string, readonly string[]>>;
  /** How long calls are kept, with the history and the undo they carry: `"2 years"`. Without it: for ever. */
  keep?: string;
  /** For how many seconds one question to the database may take when somebody waits for it: for a page, or an action they began. Then it is stopped, and the log says which one it was. Jobs and workflows take as long as they need. Without it: 15. */
  longest?: number;
  /** Packages that add to the project: `[map()]`. */
  addOns?: readonly AddOn[];
  /** Whole projects that stand in this one, each at its address: `{ "/shop": "../shop", "/quiz": "@you/quiz" }`. A folder or a package. */
  projects?: Readonly<Record<string, string>>;
  /** Pages that other sites may show in a frame, with all below them: `["/box"]`. No other page can stand in one. */
  frames?: readonly string[];
  /** Signing in. With nothing here: a code by mail, and guests may come in. */
  auth?: AuthConfig;
  /** How mails leave once it is live. In development they are shown in the terminal and the window. */
  mail?: {
    from: string;
    /** `missing` says what it lacks to send, for `sawhorse doctor`. */
    provider: ((mail: OutgoingMail) => Promise<unknown>) & { missing?: string | undefined };
  };
  /** Where files are kept once it is live. In development that is `.sawhorse/files`. */
  files?: FilesConfig;
}

/** A mail as `provider` gets it: from, to, subject and text, and sometimes html and headers. */
export type OutgoingMail = Mail & { from: string };

/** Checks the configuration. */
export const config = (options: Config): Config => options;
