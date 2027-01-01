import { asProject, start } from "@sdk-e/sawhorse-core";
import { z } from "zod";
import { notification } from "./models.ts";

/** A person's id, everybody with a role (with `of: who`, those in the organization this person works in), or somebody without an account, whose `language` you may know. */
export type To = string | z.input<typeof role> | z.input<typeof mail>;
/** A title is enough. */
export type Message = Omit<z.input<typeof notification.schema>, "read" | "question"> & {
  /** The same for who reads another language: `{ fr: { title: "…" } }`. */
  in?: Readonly<Record<string, { title: string; text?: string | undefined }>>;
};

const role = z.strictObject({ role: z.string().min(1), of: z.string().optional() });
const mail = z.strictObject({ email: z.email().toLowerCase(), language: z.string().optional() });
/** The call that tells it. Its `execute` is where the machine is. */
export const TELL = {
  kind: "message",
  name: "notify",
  inputSchema: z.strictObject({
    ...notification.schema.shape,
    in: z
      .record(z.string(), z.object({ title: z.string(), text: z.string().optional() }))
      .optional(),
    to: z.union([z.string().min(1), role, mail]),
  }),
  execute: (): unknown => undefined,
};
export type Given = z.output<typeof TELL.inputSchema>;

/**
 * Tells somebody something. It is always in their inbox, and goes where they are: push, chat or mail.
 *
 * Works inside `execute`. It happens if this call is saved, else not, and once.
 */
export const notify = async (to: To | null, message: Message): Promise<void> => {
  // Behind a job stands nobody.
  if (to === null) return;
  await asProject(() => start(TELL, { ...message, to } as Given));
};
