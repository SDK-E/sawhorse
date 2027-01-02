import { createMachine, type Machine } from "@sdk-e/sawhorse-core";
import { renderToString } from "react-dom/server";
import { afterAll, beforeAll, expect, test, vi } from "vitest";
import { voice, type VoiceOptions } from "../src/index.ts";
import { fields, Microphone, ReadAloud } from "../src/react.tsx";

let machine: Machine;
beforeAll(async () => {
  machine = await createMachine({ database: "memory:", find: () => undefined });
}, 60_000);
afterAll(() => machine.close());

const response = { timestamp: new Date(), modelId: "small" };
const made = { specificationVersion: "v4", provider: "test", modelId: "small" } as const;
const hear: VoiceOptions["hear"] = {
  ...made,
  doGenerate: async ({ audio }: { audio: Uint8Array | string }) => ({
    text: ` ${Buffer.from(audio as Uint8Array).toString()} `,
    segments: [],
    language: undefined,
    durationInSeconds: undefined,
    warnings: [],
    response,
  }),
};
const speak: NonNullable<VoiceOptions["speak"]> = {
  ...made,
  doGenerate: async ({ text, voice: by }: { text: string; voice?: string | undefined }) => ({
    audio: Buffer.from(`ID3 ${by}: ${text}`),
    warnings: [],
    response,
  }),
};

/** Sends something to it, as somebody. */
const begun = async (options: VoiceOptions) => {
  const { answer } = await voice(options).begin({ machine } as never);
  return (what: string, body: string, who: string | undefined = "ada") =>
    answer!(
      new Request(`https://club.example/api/voice/${what}`, { method: "POST", body }),
      async () => ({ who }) as never,
    ) as Promise<Response>;
};

test("what somebody says comes back as text, and an answer as sound", async () => {
  const send = await begun({ hear, speak, voice: "coral" });
  expect(await (await send("hear", "When are you open?")).json()).toEqual({
    text: "When are you open?",
  });
  const sound = await send("say", "At nine.");
  expect(sound.headers.get("content-type")).toBe("audio/mp3");
  expect(await sound.text()).toBe("ID3 coral: At nine.");
  await expect(send("hear", "")).rejects.toThrow("There is nothing to hear.");
});

test("without a voice of its own, the browser reads", async () => {
  const send = await begun({ hear });
  expect((await send("say", "At nine.")).status).toBe(204);
});

test("guests speak only where they may, and nobody without end", async () => {
  const closed = await begun({ hear });
  await expect(closed("hear", "Hello", "guest:1")).rejects.toThrow("Sign in to speak.");
  const open = await begun({ hear, guests: true, most: 2 });
  expect((await open("hear", "Hello", "guest:1")).status).toBe(200);
  for (const text of ["One", "Two"]) await open("hear", text, "bob");
  await expect(open("hear", "Three", "bob")).rejects.toMatchObject({ code: "limit_reached" });
});

const doGenerate = () => Promise.reject(new Error("no key"));
test("a model that fails says so to the developer, and something kind to the person", async () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  const send = await begun({ hear: { ...hear, doGenerate } as VoiceOptions["hear"] });
  await expect(send("hear", "Hello", "eve")).rejects.toThrow("Please write.");
  expect(log).toHaveBeenCalledWith("voice: no key");
});

test("the buttons are drawn on a server, and every chat gets one", () => {
  expect(renderToString(<Microphone onText={() => {}} />)).toContain("Speak");
  expect(renderToString(<ReadAloud text="Hello." />)).toContain("Read aloud");
  const Talk = fields["voice"]!.talk!;
  expect(renderToString(<Talk tell={() => {}} said={undefined} />)).toContain("Speak");
});
