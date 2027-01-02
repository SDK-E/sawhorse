import { SawhorseError } from "./error.ts";
import { isProject, whoNow } from "./save.ts";

/**
 * Refuses as `conflict` unless it is so.
 * @example ensure(seats > 0, "All seats are taken.")
 */
export function ensure(isSo: unknown, otherwise: string): asserts isSo {
  if (!isSo) throw new SawhorseError("conflict", otherwise);
}

/**
 * What was found, or `not_found`.
 * @example const north = ensureFound(await bed.first({ name: "North" }))
 */
export function ensureFound<T>(
  found: T,
  otherwise = "This isn’t there, or not for you.",
): NonNullable<T> {
  if (found == null) throw new SawhorseError("not_found", otherwise);
  return found;
}

/**
 * Refuses as `forbidden` unless it is so.
 * @example ensureAllowed(trip.owner === who)
 */
export function ensureAllowed(isSo: unknown, otherwise = "You may not do this."): asserts isSo {
  if (!isSo) throw new SawhorseError("forbidden", otherwise);
}

/**
 * Refuses what was typed: a form says it at the field.
 * @example ensureValid(to > from, "to", "It ends before it begins.")
 */
export function ensureValid(isSo: unknown, field: string, otherwise: string): asserts isSo {
  if (!isSo)
    throw new SawhorseError("invalid_input", otherwise, {
      details: [{ path: [field], message: otherwise }],
    });
}

/** The id of who is signed in, else `unauthenticated`. */
export function requireUser(): string {
  const who = whoNow();
  if (!who && isProject())
    throw new SawhorseError(
      "unexpected",
      "Inside asProject the project itself asks. Call requireUser() before it.",
    );
  if (!who || who.startsWith("guest:"))
    throw new SawhorseError("unauthenticated", "Sign in first.");
  return who;
}
