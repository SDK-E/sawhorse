import { createMachine, model, type Action, type Model } from "@sdk-e/sawhorse-core";
import { field, type AddOn } from "sawhorse";
import * as Y from "yjs";
import { editor, formatted } from "../src/index.ts";
import { bytesOf, outside, textOf } from "../src/merge.ts";

type Here = Parameters<AddOn["begin"]>[0];
export const note = model({
  name: "club-note",
  fields: { title: field.text(), body: formatted({ max: 200 }) },
  read: "everybody",
  write: ["own", "role:helper"],
});

/** As the part for files has it. */
const stored = model({ name: "stored-file", fields: { name: field.text() } });

/** A project with the editor, put together as the framework does it. `ben` is a helper and writes in every note. */
export async function build() {
  const known = new Map<string, Action | Model>([note, stored].map((one) => [one.name, one]));
  const machine = await createMachine({
    database: "file:",
    find: (name) => known.get(name) as Action,
  });
  await machine.rows(`create or replace function sawhorse.roles(who text, agent text default null)
    returns text[] language sql stable as $$ select case when who is null then '{project}'
    when who = 'ben' then '{user,helper}' else '{user}' end::text[] $$`);
  const things = () =>
    [...known.values()].map((made) => ({ kind: made.kind, name: made.name, made }));
  const added = await editor().begin({ machine, things } as unknown as Here);
  for (const one of added.things!) known.set(one.name, one);
  for (const one of [...Object.values(note.tools), stored.tools.create]) known.set(one.name, one);
  await machine.apply([...known.values()]);
  await added.ready!();
  machine.work();

  const does = async (action: Action, input: unknown, who: string | null) => {
    const { id } = await machine.start(action, input, { who });
    return (await machine.settled(id)).output as any;
  };
  const ask: Ask = async (who, method, path, body) => {
    const request = new Request(`https://club.example/api/editor/${path}`, {
      method,
      ...(body !== undefined && { body: JSON.stringify(body) }),
    });
    try {
      return (await added.answer!(request, async () => ({ who }) as any)) ?? new Response();
    } catch (error) {
      return new Response((error as Error).message, { status: 400 });
    }
  };
  const first = await does(note.tools.create, { title: "Bread", body: "We bake." }, "ana");
  const place = { of: note.name, record: first.id as string, field: "body" };
  return {
    machine,
    place,
    known,
    ask,
    does,
    /** The address of a file of this person. */
    file: async (who: string) =>
      `/api/files/${(await does(stored.tools.create, { name: "rose" }, who)).id as string}`,
    body: async () => (await machine.read({ who: null }, () => note.get(place.record)))?.body,
    change: (body: string, who = "ana") => does(note.tools.change, { id: place.record, body }, who),
    open: (who: string) => page(who, place, ask),
  };
}

type Ask = (who: string, method: string, path: string, body?: unknown) => Promise<Response>;
/** What a page has: its own copy of the text, and the line on which it hears of the others. */
async function page(who: string, place: Record<string, string>, ask: Ask) {
  const doc = new Y.Doc();
  const at = String(new URLSearchParams(place));
  const look = async () => {
    const answer = await ask(who, "GET", `text?${at}`);
    if (!answer.ok) throw new Error(await answer.text());
    const said = (await answer.json()) as any;
    for (const one of [said.base, ...said.steps.map((step: any) => step.change)])
      if (one) Y.applyUpdate(doc, bytesOf(one));
    return said as { base?: string; words: string; now: string; steps: unknown[] };
  };
  return {
    look,
    /** As a page does when the record says something that the text doesn't know. */
    async take() {
      const { base, words, now } = await look();
      if (now === words) return false;
      const change = outside(base ?? undefined, now);
      await ask(who, "POST", "take", { ...place, change, words: now, before: words });
      await look();
      return true;
    },
    async type(letter: number, words: string, leaving = false) {
      const before = Y.encodeStateVector(doc);
      const line = doc.getXmlFragment("default").get(0) as Y.XmlElement;
      (line.get(0) as Y.XmlText).insert(letter, words);
      const change = textOf(Y.encodeStateAsUpdate(doc, before));
      return ask(who, "POST", "write", { ...place, change, leaving });
    },
    says: () => doc.getXmlFragment("default").toJSON(),
  };
}
