import { asProject, start, type Action, type Context } from "sawhorse";

type Asked = { status: "asked" };
/** What such a model can do. */
export interface Leaving<R = any> {
  readonly name: string;
  get(id: string): Promise<R>;
  list(options: { where: Asked; limit: number }): Promise<{ id: string }[]>;
  change(id: string, values: { status: "done" | "failed" }, where: Asked): Promise<unknown>;
}
export type Send = Action<{ id: string }>;
/**
 * Money that leaves. It is asked for with its own number as the key, again and again until the company said yes or no.
 * `back`: what is put right when they said no.
 */
export const sending = <R extends { status: string }>(
  { name, get, change }: Leaving<R>,
  send: (asked: R, context: Context) => Promise<boolean>,
  back: (asked: R) => Promise<unknown>,
): Send => ({
  name: `${name}-send`,
  kind: "money",
  retries: 8,
  async execute({ id }, context) {
    const asked = await context.read(() => asProject(() => get(id)));
    if (asked.status !== "asked") return;
    const done = await send(asked, context);
    await asProject(async () => {
      await change(id, { status: done ? "done" : "failed" }, { status: "asked" });
      if (!done) await back(asked);
    });
  },
});
/** It leaves once this call is saved, else not. */
export const sendSoon = ({ name }: Leaving, id: string) =>
  start({ kind: "money", name: `${name}-send`, execute: () => {} }, { id });
