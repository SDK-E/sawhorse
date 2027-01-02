import { expect, test, vi } from "vitest";
import { applyAwarenessUpdate, Awareness, encodeAwarenessUpdate } from "y-protocols/awareness";
import * as Y from "yjs";
import { bytesOf, textOf } from "../src/merge.ts";
import { build } from "./house.ts";

const soon = { timeout: 5000, interval: 50 };

test("two people write in one text, and the record says what both wrote", async () => {
  const { open, body } = await build();
  const [ana, ben] = [await open("ana"), await open("ben")];
  // Both bring in what the record says already, and it is there once.
  await Promise.all([ana.take(), ben.take()]);
  await ana.look();
  expect(ana.says()).toBe("<paragraph>We bake.</paragraph>");

  await Promise.all([ana.type(7, " bread"), ben.type(0, "Yes: ")]);
  await Promise.all([ana.look(), ben.look()]);
  expect(ana.says()).toBe("<paragraph>Yes: We bake bread.</paragraph>");
  expect(ben.says()).toBe(ana.says());
  expect(await body()).toBe("We bake.");

  await ben.type(0, "", true);
  await vi.waitFor(async () => expect(await body()).toBe("Yes: We bake bread."), soon);
  // The steps are gone now, and who comes later sees the same.
  const late = await open("ana");
  expect((await late.look()).steps).toEqual([]);
  expect(late.says()).toBe(ana.says());
});

test("what an agent or a form changes meanwhile comes into the text, and no word is lost", async () => {
  const { open, change, body } = await build();
  const ana = await open("ana");
  await ana.take();
  await ana.type(7, " bread");
  await change("We bake. Come early.", "ben");
  // The record isn't overwritten with a text that doesn't know of it.
  await ana.type(0, "Hello. ", true);
  await new Promise((go) => setTimeout(go, 300));
  expect(await body()).toBe("We bake. Come early.");
  expect(await ana.take()).toBe(true);
  expect(ana.says()).toBe("<paragraph>Hello. We bake bread. Come early.</paragraph>");
  await ana.type(0, "", true);
  await vi.waitFor(
    async () => expect(await body()).toBe("Hello. We bake bread. Come early."),
    soon,
  );
  expect(await ana.take()).toBe(false);
});

test("only who may change the record opens its text, and only a formatted field is one", async () => {
  const { open, ask, place } = await build();
  await expect((await open("eve")).look()).rejects.toThrow("no such club-note that you may change");
  for (const path of ["write", "take", "here"])
    expect(
      (await ask("eve", "POST", path, { ...place, change: "AAA=", words: "", before: "" })).status,
    ).toBe(400);
  const title = new URLSearchParams({ ...place, field: "title" });
  expect(await (await ask("ana", "GET", `text?${title}`)).text()).toContain(
    'no formatted field "title"',
  );
});

test("what is no change of a text is refused, and the text stays", async () => {
  const { open, ask, place } = await build();
  const ana = await open("ana");
  await ana.take();
  expect((await ask("ana", "POST", "write", { ...place, change: "//8=" })).status).toBe(400);
  expect((await (await open("ben")).look()).steps).toHaveLength(1);
});

test("whoever has it open hears what others write and where they are", async () => {
  const { open, ask, place } = await build();
  const ana = await open("ana");
  await ana.take();
  const line = await ask("ben", "GET", `live?${new URLSearchParams(place)}`);
  const reader = line.body!.pipeThrough(new TextDecoderStream() as any).getReader();
  let heard = "";
  void (async () => {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) return;
      heard += value;
    }
  })();
  await ana.type(0, "Now ");
  const where = new Awareness(new Y.Doc());
  // Whoever says they are somebody else is called by their own name all the same.
  where.setLocalState({ cursor: { anchor: 1 }, user: { id: "boss", name: "The boss" } });
  const change = textOf(encodeAwarenessUpdate(where, [where.clientID]));
  await ask("ana", "POST", "here", { ...place, change });
  await vi.waitFor(() => expect(heard).toContain('{"here":'), soon);
  const said = bytesOf(heard.match(/"here":"([^"]+)"/)![1]!);
  const seen = new Awareness(new Y.Doc());
  applyAwarenessUpdate(seen, said, null);
  expect(seen.getStates().get(where.clientID)).toEqual({
    cursor: { anchor: 1 },
    user: { id: "ana", name: "", color: expect.stringMatching(/^#/) },
  });
  where.destroy();
  seen.destroy();
  expect(heard).toMatch(/^data: null\n\ndata: \{"n":2,"change":"[^"]+"\}\n\n/);
  await reader.cancel();
});

test("a picture of one is saved by another, and nobody gets at a file by writing its address", async () => {
  const { open, body, file, ask, place } = await build();
  const [ana, ben] = [await open("ana"), await open("ben")];
  await ana.take();
  await ben.look();
  const [shown, secret] = [await file("ana"), await file("ana")];
  const tell = (who: string, address: string) =>
    ask(who, "POST", "picture", { ...place, file: address.split("/").at(-1) });
  expect((await tell("ana", shown)).ok).toBe(true);
  expect((await tell("ben", secret)).ok).toBe(false);
  await ben.type(0, `${secret} `);
  await ana.look();
  // Ana saves, and could open it.
  await ana.type(secret.length + 8, ` ${shown}`, true);
  await vi.waitFor(async () => expect(await body()).toContain("bake"), soon);
  await vi.waitFor(async () => expect(await body()).toBe(`# We bake ${shown}.`), soon);
});
