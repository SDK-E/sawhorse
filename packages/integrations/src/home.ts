import { createHash } from "node:crypto";
import { EncryptJWT, jwtDecrypt, type JWTPayload } from "jose";
import { SawhorseError, type AddOn } from "sawhorse";
import type { Service } from "./service.ts";

export interface Home extends Pick<Parameters<AddOn["begin"]>[0], "machine" | "url"> {
  services: ReadonlyMap<string, Service>;
  /** The first one locks, each of them opens: so a key can be changed. */
  secrets: readonly string[];
}
let now: Home | undefined;
export const settle = (one: Home): void => void (now = one);
export function home(): Home {
  if (now) return now;
  throw new SawhorseError("not_configured", "Put integrations(…) into addOns first.");
}

const keyOf = (secret: string): Uint8Array => createHash("sha256").update(secret).digest();
/** Locks something up. It opens only for the same `what`, so it can't be moved to another place. */
export const seal = (what: string, value: object, until?: string): Promise<string> => {
  const token = new EncryptJWT({ ...value }).setAudience(what);
  if (until) token.setExpirationTime(until);
  const header = { alg: "dir", enc: "A256GCM" };
  return token.setProtectedHeader(header).encrypt(keyOf(home().secrets[0]!));
};
/** Opens it, or gives nothing when it isn't ours, was changed or is too old. */
export async function open<T>(what: string, sealed: string): Promise<(T & JWTPayload) | undefined> {
  for (const secret of home().secrets) {
    const found = await jwtDecrypt<T>(sealed, keyOf(secret), { audience: what }).catch(() => null);
    if (found) return found.payload;
  }
  return undefined;
}
