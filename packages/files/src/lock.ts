import { randomUUID } from "node:crypto";
import { setTimeout as wait } from "node:timers/promises";
import { SawhorseError, type Machine } from "@sdk-e/sawhorse-core";
import type { Locker } from "@tus/server";

const TAKE = `update sawhorse.content set taker = $2, taken = now()
  where id = $1 and (taker is null or taker = $2 or taken < now() - interval '6 seconds') returning id`;
const LEAVE = "update sawhorse.content set taker = null where id = $1 and taker = $2";
const ASK =
  "select pg_notify('sawhorse_news', json_build_object('id', 'upload:' || $1::text)::text)";

/**
 * One request at a time writes to a file, in all programs together: else what is left of a broken line
 * and what comes over the new one end up in each other. Whoever has it is asked to let go. A program that died has let go after 6 seconds.
 */
export const lockerOf = (machine: Machine): Locker => ({
  newLock(id) {
    const values = [id, randomUUID()];
    const take = async () => (await machine.rows(TAKE, values)).length > 0;
    const rest: (() => void)[] = [];
    return {
      async lock(_, leave) {
        for (let tries = 0; !(await take()); tries++) {
          if (tries > 150) throw new SawhorseError("conflict", "This file is still being sent.");
          await machine.rows(ASK, [id]);
          await wait(100);
        }
        const timer = setInterval(() => void take().then((mine) => mine || leave(), leave), 2000);
        rest.push(machine.listen(`upload:${id}`, leave), () => clearInterval(timer));
      },
      async unlock() {
        for (const one of rest) one();
        await machine.rows(LEAVE, values);
      },
    };
  },
});
