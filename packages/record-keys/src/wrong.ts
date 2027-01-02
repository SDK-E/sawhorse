import { SawhorseError } from "sawhorse";

const MINUTE = 60_000;
/** So many wrong keys from one address in a minute, and no more questions to the database. */
const MOST = 20;
/** What is kept in memory stays small, whatever comes in. */
const KEPT = 10_000;

const wrong = new Map<string, { times: number; until: number }>();
const good = new Set<string>();
const keep = (all: { size: number; clear: () => void }) => all.size >= KEPT && all.clear();

/** Looks a key up, unless too many wrong ones came from there. One that was good lately is always looked up: a device isn't shut out by another behind the same address. */
export async function tooMany<R>(
  hash: string,
  address: string = "",
  look: () => Promise<R[]>,
): Promise<R | undefined> {
  const now = Date.now();
  const before = wrong.get(address);
  const so = before && before.until > now ? before : { times: 0, until: now + MINUTE };
  if (so.times >= MOST && !good.has(hash))
    throw new SawhorseError("limit_reached", "Too many wrong keys. Try again in a minute.");
  const [found] = await look();
  keep(found ? good : wrong);
  if (found) good.add(hash);
  else {
    good.delete(hash);
    wrong.set(address, { times: so.times + 1, until: so.until });
  }
  return found;
}
