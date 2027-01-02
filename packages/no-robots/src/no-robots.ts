import { join } from "node:path";
import { unescape } from "node:querystring";
import { SawhorseError, type AddOn } from "sawhorse";
import { workOf } from "./work.ts";

/** Who asks. The key of a program gets in only with one of these names. */
type WhoAsks = (
  ...may: string[]
) => ReturnType<Parameters<NonNullable<Awaited<ReturnType<AddOn["begin"]>>["answer"]>>[1]>;

/** What robots are kept away from. */
export interface NoRobotsOptions {
  /** The actions that guests send, and the agents they may write to. Whoever signed in isn't asked. */
  forms: readonly { readonly name: string }[];
  /** How often guests send one of them within ten minutes on a busy day. Beyond that their browsers work longer. Left out: 100. */
  usual?: number;
}

/** What a browser sends its work in. */
const HEADER = "no-robots";

/**
 * Forms that guests send, kept free of robots. The browser works for a moment when somebody presses the button, and
 * nobody solves a puzzle or is sent to another company.
 */
export const noRobots = ({ forms, usual = 100 }: NoRobotsOptions): AddOn => ({
  name: "no-robots",
  react: "@sdk-e/sawhorse-no-robots/react",
  words: join(import.meta.dirname, "../words"),
  begin({ machine }) {
    const names = new Set(forms.map(({ name }) => name));
    const { give, isDone } = workOf(machine, usual);
    return {
      // All of them, for a name may be written in more than one way: "contact%2Dus".
      serves: ["/api/actions/:name", "/api/agents/:name"],
      async answer(request, whoAsks: WhoAsks) {
        const form = unescape(new URL(request.url).pathname.split("/").at(-1)!);
        if (request.method !== "POST" || !names.has(form)) return;
        if (!(await whoAsks(form)).who?.startsWith("guest:")) return;
        const said = request.headers.get(HEADER);
        if (said && (await isDone(form, said))) return;
        throw new SawhorseError(
          "no_robots.work",
          "This form is for people. Send it from its page.",
          {
            status: 428,
            details: await give(form),
          },
        );
      },
    };
  },
});
