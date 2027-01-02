import { asProject, type Machine } from "@sdk-e/sawhorse-core";
import type { AuthConfig } from "./config.ts";
import { WHO_IS } from "./tables.ts";
import { asValues } from "./who.ts";

export const NOT_IN = "This address may not come in here. Ask whoever runs it.";

/** Whether whoever has this mail address may come in, by `only` of the configuration. */
export async function mayCome(machine: Machine, { only }: AuthConfig, address: string) {
  if (!only) return true;
  const email = address.toLowerCase();
  if (typeof only === "function")
    return machine.read({ who: null }, () => asProject(async () => only(email)));
  const fits = [email, email.slice(email.lastIndexOf("@"))];
  return only.some((one) => fits.includes(one.toLowerCase()));
}

/** The same for somebody with an account. One who is made in this very moment isn't found, and was asked about already. */
export async function mayStay(machine: Machine, auth: AuthConfig, id: string): Promise<boolean> {
  const [one] = auth.only ? await machine.rows<{ email: string }>(WHO_IS, asValues(id)) : [];
  return !one || mayCome(machine, auth, one.email);
}
