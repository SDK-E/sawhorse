import { createHash, randomInt } from "node:crypto";
import { createChallenge, verifySolution, type Challenge } from "altcha-lib";
import { deriveKey } from "altcha-lib/algorithms/pbkdf2";
import type { Payload } from "altcha-lib/types";
import type { AddOn } from "sawhorse";

type Machine = Parameters<AddOn["begin"]>[0]["machine"];
/** A try takes about a millisecond, here and in a browser. */
const COST = 5000;
/** So many tries on a quiet day: a laptop takes about a third of a second, an older phone two seconds. */
const TRIES = 200;
/** In milliseconds. Long enough for a slow phone, too short to keep many of them for later. */
const LASTS = 300_000;

/** This project's own, and the same in all its programs. Nobody is ever given it. */
const SECRET = "select id from sawhorse.place";
const TIMES = "select sawhorse.use($1, $2::interval) as times";

/** Gives out work, and looks at what comes back. What was done counts once, for one form. */
export function workOf(machine: Machine, usual: number) {
  let secrets: Promise<[string, string]> | undefined;
  const makeSecrets = async (): Promise<[string, string]> => {
    const [place] = await machine.rows<{ id: string }>(SECRET);
    const secret = (of: string) =>
      createHash("sha256").update(`no-robots ${of} ${place!.id}`).digest("hex");
    return [secret("task"), secret("answer")];
  };
  const mine = () =>
    (secrets ??= makeSecrets().catch((error: unknown) => {
      secrets = undefined;
      throw error;
    }));
  const timesOf = async (what: string, within: string): Promise<number> =>
    (await machine.rows<{ times: number }>(TIMES, [`no-robots ${what}`, within]))[0]!.times;

  return {
    /** Twice as much each time twice as many ask as on a usual day, up to sixteen times: a flood pays for itself. */
    async give(form: string): Promise<Challenge> {
      const asked = await timesOf(`asked ${form}`, "10 minutes");
      const tries = TRIES * Math.min(16, Math.max(1, asked / usual));
      const [hmacSignatureSecret, hmacKeySignatureSecret] = await mine();
      return createChallenge({
        algorithm: "PBKDF2/SHA-256",
        cost: COST,
        counter: randomInt(Math.ceil(tries / 2), Math.ceil(tries * 1.5)),
        data: { form },
        deriveKey,
        expiresAt: new Date(Date.now() + LASTS),
        hmacSignatureSecret,
        hmacKeySignatureSecret,
      });
    },
    async isDone(form: string, said: string): Promise<boolean> {
      const { challenge, solution } = read(said) ?? {};
      if (!challenge?.parameters || !solution) return false;
      const [hmacSignatureSecret, hmacKeySignatureSecret] = await mine();
      const all = { challenge, solution, deriveKey, hmacSignatureSecret, hmacKeySignatureSecret };
      const { verified } = await verifySolution(all);
      if (!verified || challenge.parameters.data?.["form"] !== form) return false;
      return (await timesOf(`done ${challenge.signature}`, "1 hour")) === 1;
    },
  };
}

function read(said: string): Partial<Payload> | undefined {
  try {
    return JSON.parse(Buffer.from(said, "base64").toString()) as Partial<Payload>;
  } catch {
    return undefined;
  }
}
