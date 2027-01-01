import { setTimeout as wait } from "node:timers/promises";
import { SawhorseError, type AddOn } from "sawhorse";
import type { Position } from "./distance.ts";

type Machine = Parameters<AddOn["begin"]>[0]["machine"];

/** A service that answers like Nominatim, the search of OpenStreetMap. */
export interface Finder {
  /** The address that is asked, with a key in it where the service wants one: `https://places.example/search?key=…`. */
  service: string;
  /** How often it may be asked each second, by all servers of the project together. Left out: once. */
  perSecond?: number;
}
export interface Found {
  name: string;
  at: Position;
}

const KEPT = 1000;
const TRIES = 8;
const USED = "select sawhorse.use('maps', '1 second') as times";

/** Asks for places by their name, never faster than allowed, and the same only once. */
export function finderOf({ service, perSecond = 1 }: Finder, machine: Machine, agent: string) {
  const known = new Map<string, Promise<Found[]>>();
  const turn = async (left = TRIES): Promise<void> => {
    const [used] = await machine.rows<{ times: number }>(USED, []);
    if (used!.times <= perSecond) return;
    if (left === 0)
      throw new SawhorseError(
        "maps.busy",
        "Many people are looking for places. Try again in a moment.",
        {
          status: 503,
        },
      );
    await wait(1000 - (Date.now() % 1000) + Math.random() * 100);
    return turn(left - 1);
  };
  const ask = async (words: string, language: string): Promise<Found[]> => {
    await turn();
    const url = new URL(service);
    for (const [name, value] of Object.entries({ q: words, format: "json", limit: "5" }))
      url.searchParams.set(name, value);
    const headers = { "user-agent": agent, "accept-language": language };
    const answer = await fetch(url, { headers, signal: AbortSignal.timeout(8000) });
    if (answer.status === 404) return []; // some say so when they find nothing
    if (!answer.ok)
      throw new Error(`${url.host} answers ${answer.status} to a search for a place.`);
    const found = (await answer.json()) as { display_name: string; lat: string; lon: string }[];
    return found.map(({ display_name: name, lat, lon }) => ({
      name,
      at: { latitude: Number(lat), longitude: Number(lon) },
    }));
  };
  return (said: string, language: string): Promise<Found[]> => {
    const words = said.trim().replace(/\s+/g, " ").slice(0, 200);
    if (words.length < 2) return Promise.resolve([]);
    const key = `${language} ${words.toLowerCase()}`;
    const before = known.get(key);
    if (before) return before;
    const found = ask(words, language);
    known.set(key, found);
    found.catch(() => known.delete(key));
    if (known.size > KEPT) known.delete(known.keys().next().value!);
    return found;
  };
}
