import type { Challenge } from "altcha-lib";
import { secondTry } from "sawhorse/react";

/** The browser does the work, and the same form goes out again with it. Loaded when the first one is sent. */
secondTry["no_robots.work"] = async (challenge) => {
  const [{ solveChallenge }, { deriveKey }] = await Promise.all([
    import("altcha-lib"),
    import("altcha-lib/algorithms/web/pbkdf2"),
  ]);
  const solution = await solveChallenge({ challenge: challenge as Challenge, deriveKey });
  return solution ? { "no-robots": btoa(JSON.stringify({ challenge, solution })) } : undefined;
};
