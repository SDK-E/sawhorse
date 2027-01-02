import { join } from "node:path";
import { generateSpeech, transcribe, type SpeechModel, type TranscriptionModel } from "ai";
import { SawhorseError, type AddOn } from "sawhorse";

/** Who listens, and who reads aloud. */
export interface VoiceOptions {
  /** Writes down what people say: `openai.transcription("gpt-4o-mini-transcribe")`, or another one of the AI SDK. */
  hear: Exclude<TranscriptionModel, string>;
  /** Reads aloud: `openai.speech("gpt-4o-mini-tts")`. Left out: the browser does it, which costs nothing. */
  speak?: Exclude<SpeechModel, string>;
  /** Which voice, as its maker calls it: `"coral"`. */
  voice?: string;
  /** How often one person is heard within an hour, and ten times as many sentences read to. Left out: 100. */
  most?: number;
  /** Guests may speak too. All of them together are heard ten times as often as one person. Left out: only who signed in. */
  guests?: boolean;
}

const LONGEST = 10_000_000; // some ten minutes, as browsers record
const TEXT = 2000;
const USED = "select sawhorse.use($1, '1 hour') as times";

type Code = ConstructorParameters<typeof SawhorseError>[0];
const refuse = (code: Code, message: string): never => {
  throw new SawhorseError(code, message);
};

async function heard({ hear }: VoiceOptions, request: Request): Promise<Response> {
  const audio = new Uint8Array(await request.arrayBuffer());
  if (audio.length === 0) refuse("invalid_input", "There is nothing to hear.");
  const { text } = await transcribe({ model: hear, audio, abortSignal: request.signal });
  return Response.json({ text: text.trim() });
}

async function said({ speak, voice }: VoiceOptions, request: Request): Promise<Response> {
  const text = (await request.text()).slice(0, TEXT);
  if (!speak || !text.trim()) return new Response(null, { status: 204 });
  const { audio } = await generateSpeech({
    model: speak,
    text,
    ...(voice && { voice }),
    abortSignal: request.signal,
  });
  return new Response(new Uint8Array(audio.uint8Array), {
    headers: { "content-type": audio.mediaType, "cache-control": "no-store" },
  });
}

const GUESTS = "guests";
/** Whose turns are counted: one person's, or those of all guests together. */
function speakerOf(who: string | null | undefined, { guests }: VoiceOptions): string {
  if (who && !who.startsWith("guest:")) return who;
  return guests ? GUESTS : refuse("unauthenticated", "Sign in to speak.");
}

/** What the browser asks for, and how many times more often than it speaks. */
const ASKED: Readonly<Record<string, { does: typeof heard; times: number }>> = {
  hear: { does: heard, times: 1 },
  say: { does: said, times: 10 },
};

/** People speak to the agents, in every `<Chat>`, and hear the answer. Nothing that is said is kept as sound. */
export const voice = (options: VoiceOptions): AddOn => ({
  name: "voice",
  react: "@sdk-e/sawhorse-voice/react",
  words: join(import.meta.dirname, "../words"),
  maxSize: LONGEST,
  begin: ({ machine }) => ({
    async answer(request, whoAsks) {
      const what = new URL(request.url).pathname.split("/")[3] ?? "";
      const asked = ASKED[what];
      if (!asked || request.method !== "POST") return;
      const { who } = await whoAsks();
      const by = speakerOf(who, options);
      const [used] = await machine.rows<{ times: number }>(USED, [`voice:${what}:${by}`]);
      if (used!.times > (options.most ?? 100) * asked.times * (by === GUESTS ? 10 : 1))
        refuse("limit_reached", "You have spoken a lot. Write for now, and speak again later.");
      try {
        return await asked.does(options, request);
      } catch (error) {
        if (SawhorseError.is(error)) throw error;
        console.error(`voice: ${(error as Error).message}`);
        return refuse("provider_unavailable", "The voice doesn't work just now. Please write.");
      }
    },
  }),
});
