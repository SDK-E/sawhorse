import { action, webhook, z, type Action, type Context } from "sawhorse";
import { home } from "./home.ts";
import type { Client, Service } from "./service.ts";

/** What a project does when the service calls. */
export interface HeardOptions<M> {
  /** `meeting-moved`. The service calls `/api/webhooks/meeting-moved`. */
  name: string;
  description?: string;
  /** Whether it really comes from them, as in any webhook. */
  verify: Parameters<typeof webhook>[0]["verify"];
  /** What they send. Left out: anything. */
  inputSchema?: z.ZodType<M>;
  /** Whose it is, as the service calls that account. Left out: for the one of the whole project. */
  account?: (message: M) => string;
  /** Runs once for each who linked that account, in their name. */
  execute: (message: M, account: Client, context: Context) => unknown;
}
const WHOSE = `select owner, by from linked_account where service = $1 and ($2::text is null or number = $2) and trouble is null`;

export function heard<M>(service: Service, options: HeardOptions<M>): Action[] {
  const { name, description = "", verify, account, execute } = options;
  const inputSchema = (options.inputSchema ?? z.unknown()) as z.ZodType<M>;
  const one = action({
    name: `${name}-for`,
    description,
    roles: ["project"],
    inputSchema: z.object({ owner: z.string(), message: inputSchema }),
    execute: ({ owner, message }, context) =>
      execute(message as M, service.for(context, owner), context),
  });
  const all = webhook({
    name,
    description,
    inputSchema,
    verify,
    execute: async (message, { key }) => {
      const { machine } = home();
      const whose = [service.name, account ? account(message as M) : null];
      const owners = await machine.rows<{ owner: string }>(WHOSE, whose);
      for (const { owner } of owners)
        await machine.start(one, { owner, message }, { who: null, key: `${key} ${owner}` });
      return owners.length;
    },
  });
  return [all, one];
}
