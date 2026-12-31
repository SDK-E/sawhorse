import { asProject, SawhorseError, sql } from "@sdk-e/sawhorse-core";
import { WHO_IS } from "./tables.ts";

/** Somebody with an account. Who gave no name is called by the mail address. */
export interface Person {
  /** What `who` and `owner` say. */
  id: string;
  name: string;
  email: string;
  roles: string[];
  image: string | null;
  /** Where they work, for a `who` like `ana@acme`. */
  organization: { id: string; name: string; image: string | null } | null;
}
/**
 * One, some, or everybody with a role. For one like `organization:owner`, `of` is somebody in that organization.
 * By mail address, somebody is found alone and once more for each organization they work in.
 */
export type Whom =
  | string
  | readonly string[]
  | { role: string; of?: string | undefined }
  | { email: string };

/** The three values for `WHO_IS`: ids, role, organization. */
export function asValues(whom: Whom): unknown[] {
  if (typeof whom === "string" || Array.isArray(whom)) return [[whom].flat(), null, null];
  if ("email" in whom) return [null, `mail:${whom.email}`, null];
  const { role, of = "" } = whom as { role: string; of?: string };
  const place = role.startsWith("organization:") ? of.split("@")[1] : null;
  if (place !== undefined) return [null, role, place];
  throw new SawhorseError("invalid_input", "Say in whose organization: add of: context.who.");
}

/**
 * Who somebody is, with name, mail address and picture, and the organization they are in. A guest isn't found. Works inside `execute`.
 *
 * It asks as the project: give on only what whoever asks may know.
 */
export const people = async (whom: Whom): Promise<Person[]> =>
  asProject(() => sql<Person>(WHO_IS, asValues(whom)));
