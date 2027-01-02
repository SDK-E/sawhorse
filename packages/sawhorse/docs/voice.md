# Voice

People speak to your agents and hear the answer, in every `<Chat>`. And anywhere on a page somebody can speak instead of typing, or have a text read aloud.

```
pnpm add @sdk-e/sawhorse-voice @ai-sdk/openai
```

```ts
// sawhorse.config.ts
import { openai } from "@ai-sdk/openai";
import { voice } from "@sdk-e/sawhorse-voice";
import { config } from "sawhorse";

export default config({
  addOns: [voice({ hear: openai.transcription("gpt-4o-mini-transcribe") })],
});
```

"Speak" now stands in every chat. It writes down what somebody says once they have finished, sends it, and reads the answer aloud sentence by sentence while the rest is still being written. Then it listens again, so a conversation needs one press. Eight seconds of silence end it, and so does a press on "Stop the voice".

The agent is the same as in writing: the same tools, limits and [questions before something serious](tools.md). What needs a yes waits for a press on the page. A voice alone approves nothing. Tell the agent in its `instructions` to answer in a few short sentences: nobody wants to hear a table.

| | |
|---|---|
| `hear` | writes down what people say: any transcription model of the AI SDK. One on a server of yours works too: `createOpenAI({ baseURL }).transcription("whisper-1")` |
| `speak` | reads aloud: `openai.speech("gpt-4o-mini-tts")`. Left out, the browser does it, which costs nothing and sounds as good as the device |
| `voice` | which one, as its maker calls it: `"coral"` |
| `guests` | `true`: everybody may speak. Left out: only who signed in |
| `most` | how often one person is heard within an hour. Left out: 100 |

## On any page

```tsx
import { Microphone, ReadAloud } from "@sdk-e/sawhorse-voice/react";

<Microphone onText={(text) => setNote(text)} />
<ReadAloud text={article.body} />
```

## What happens with the sound

It goes to the maker of the model and is not kept in your project. Say so where you say what you do with people's data. A browser opens the microphone only on a page with `https://`, and on `localhost`, and asks the person first. To try it with your phone while you build, [put the project on a server](live.md).

The words on the buttons are there in English, French, Spanish, German and Arabic.
