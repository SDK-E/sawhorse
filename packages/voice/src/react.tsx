import { useCallback, useEffect, useRef, useState } from "react";
import { Button, Row, useSay, type FieldKind } from "sawhorse/react";
import { listen } from "./listen.ts";
import { sentences } from "./sentences.ts";
import { speaker, wake, type Speaker } from "./speaker.ts";

type Said = { id: string; text: string; over: boolean };

const WHY: Record<string, string> = {
  NotAllowedError: "The microphone is not allowed here. Allow it in your browser.",
  NotFoundError: "There is no microphone here.",
};
const language = (): string => document.documentElement.lang || navigator.language;

async function written(sound: Blob): Promise<string> {
  const headers = { "content-type": sound.type || "audio/webm" };
  const answer = await fetch("/api/voice/hear", { method: "POST", body: sound, headers });
  const { text, error } = (await answer.json()) as { text: string; error?: { message: string } };
  if (error) throw new Error(error.message);
  return text;
}

type State = "off" | "listening" | "writing";

/** Hears one thing that somebody says, and gives it as text. */
function useEar(onText: (text: string) => void) {
  const [state, setState] = useState<State>("off");
  const [trouble, setTrouble] = useState("");
  const pressed = useRef<AbortController>(undefined);
  const isLeft = useRef(false);
  const told = useRef(onText);
  told.current = onText;
  const finish = useCallback(() => pressed.current?.abort(), []);
  const leave = useCallback(() => {
    isLeft.current = true;
    finish();
    setState("off");
  }, [finish]);
  const hear = useCallback(async () => {
    const until = new AbortController();
    pressed.current = until;
    isLeft.current = false;
    const isMine = () => pressed.current === until && !isLeft.current;
    setTrouble("");
    setState("listening");
    try {
      const sound = await listen(until.signal);
      if (!isMine()) return;
      if (sound) setState("writing");
      const text = sound && (await written(sound));
      if (isMine() && text) told.current(text);
    } catch (error) {
      const { name, message } = error as Error;
      if (isMine()) setTrouble(WHY[name] ?? message);
    }
    if (isMine()) setState("off");
  }, []);
  useEffect(() => leave, [leave]);
  return { state, trouble, hear, finish, leave };
}

/** The button of an ear: it opens it, and says that one is done. */
function Ear({ ear, label }: { ear: ReturnType<typeof useEar>; label: string }) {
  const say = useSay();
  const { state, trouble, hear, finish, leave } = ear;
  const status = trouble ? { text: say(trouble), urgent: true } : undefined;
  if (state === "listening")
    return (
      <Row>
        <span role="status">{say("Listening…")}</span>
        <Button variant="ghost" onPress={finish}>
          {say("Done")}
        </Button>
        <Button variant="ghost" onPress={leave}>
          {say("Cancel")}
        </Button>
      </Row>
    );
  const open = () => {
    wake();
    void hear();
  };
  return (
    <Button variant="ghost" onPress={open} loading={state === "writing"} status={status}>
      {state === "writing" ? say("Writing it down…") : label}
    </Button>
  );
}

/** What a microphone does with what it hears. */
export interface MicrophoneProps {
  /** Gets what was said, as text. */
  onText: (text: string) => void;
  /** What the button says. Left out: "Speak". */
  children?: string;
}

/** Somebody speaks instead of typing: a note, a search, a long answer. It stops by itself once they have finished. */
export function Microphone({ onText, children }: MicrophoneProps) {
  const say = useSay();
  return <Ear ear={useEar(onText)} label={children ?? say("Speak")} />;
}

/** What is read aloud. */
export interface ReadAloudProps {
  text: string;
  /** What the button says. Left out: "Read aloud". */
  children?: string;
}

/** A button that reads a text to somebody, sentence after sentence. */
export function ReadAloud({ text, children }: ReadAloudProps) {
  const say = useSay();
  const [reading, setReading] = useState<Speaker>();
  useEffect(() => () => reading?.silence(), [reading]);
  const begin = () => {
    wake();
    const one = speaker(language());
    for (const sentence of sentences(language())(text, true)) one.say(sentence);
    setReading(one);
    void one.done().then(() => setReading((now) => (now === one ? undefined : now)));
  };
  return (
    <Button variant="ghost" onPress={reading ? () => setReading(undefined) : begin}>
      {reading ? say("Stop reading") : (children ?? say("Read aloud"))}
    </Button>
  );
}

/** The answer one waits for: what had been said before, and who reads it. */
interface Awaited {
  before: Said | undefined;
  cut: ReturnType<typeof sentences>;
  reader: Speaker;
}

/** What is new in it since somebody spoke. */
function newIn({ before }: Awaited, { id, text, over }: Said): { text: string; over: boolean } {
  if (id !== before?.id) return { text, over };
  if (before.over) return { text: "", over: false };
  return { text: text.startsWith(before.text) ? text.slice(before.text.length) : text, over };
}

/** A conversation by voice: one speaks, it answers aloud, and then it listens again. */
function Talk({ tell, said }: { tell: (text: string) => void; said: Said | undefined }) {
  const say = useSay();
  const [awaited, setAwaited] = useState<Awaited>();
  const ear = useEar((text) => {
    setAwaited({ before: said, cut: sentences(language()), reader: speaker(language()) });
    tell(text);
  });
  const { hear } = ear;
  useEffect(() => () => awaited?.reader.silence(), [awaited]);
  useEffect(() => {
    if (!awaited || !said) return;
    const { text, over } = newIn(awaited, said);
    for (const sentence of awaited.cut(text, over)) awaited.reader.say(sentence);
    if (!over) return;
    if (!said.text) return setAwaited(undefined); // it failed, and the page says why
    void awaited.reader.done().then((isRead) => {
      if (!isRead) return;
      setAwaited(undefined);
      void hear();
    });
  }, [awaited, said, hear]);
  if (!awaited) return <Ear ear={ear} label={say("Speak")} />;
  return (
    <Button variant="ghost" onPress={() => setAwaited(undefined)}>
      {say("Stop the voice")}
    </Button>
  );
}

/** Puts a microphone into every `<Chat>`. The framework takes it from here. */
export const fields: Readonly<Record<string, FieldKind>> = { voice: { talk: Talk } };
