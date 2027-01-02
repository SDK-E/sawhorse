# voice

People speak to your agents and hear the answer, in every `<Chat>`. An add-on for `sawhorse`.

    pnpm add @sdk-e/sawhorse-voice @ai-sdk/openai

    // sawhorse.config.ts
    import { openai } from "@ai-sdk/openai";
    import { voice } from "@sdk-e/sawhorse-voice";

    addOns: [voice({ hear: openai.transcription("gpt-4o-mini-transcribe") })],

- Beside the field of every chat stands "Speak". It writes down what somebody says once they have finished, sends it, reads the answer aloud while it is being written, and listens again. Eight seconds of silence end it.
- The agent is the same as in writing, with its tools, limits and questions. What needs a yes waits for a press on the page: a voice alone approves nothing.
- `hear` is any transcription model of the AI SDK. One on your own server works too: `createOpenAI({ baseURL }).transcription("whisper-1")`.
- `speak: openai.speech("gpt-4o-mini-tts")`, with `voice: "coral"`, reads aloud. Left out, the browser does it, which costs nothing.
- Only who signed in may speak; with `guests: true` everybody. One person is heard `most` times within an hour, 100 if left out.
- No sound is kept. It goes to the maker of the model, so say so where you say what you do with data.
- Tell the agent in its `instructions` to answer in a few short sentences.

On any page, from `@sdk-e/sawhorse-voice/react`:

    <Microphone onText={(text) => setNote(text)} />
    <ReadAloud text={article.body} />

- A browser opens the microphone only on a page with `https://`, and on `localhost`.

All of it: `pnpm sawhorse docs voice`.
