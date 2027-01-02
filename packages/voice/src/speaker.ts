/** A sound of nothing. Phones let a page play only what began with a press, so this one opens the way. */
const NOTHING =
  "data:audio/wav;base64,UklGRigAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YQQAAAAAAAAA";
let sound: HTMLAudioElement | undefined;
/** Whether the server has a voice of its own. Nobody knows until it was asked once. */
let isServed = true;

/** Call it in the press of a button, before anything is to be heard. */
export function wake(): void {
  sound ??= new Audio();
  sound.src = NOTHING;
  sound.play().catch(() => {});
  globalThis.speechSynthesis?.speak(new SpeechSynthesisUtterance(""));
}

async function served(text: string): Promise<Blob | undefined> {
  if (!isServed) return;
  const answer = await fetch("/api/voice/say", { method: "POST", body: text }).catch(() => {});
  if (answer?.status === 204) isServed = false;
  return answer?.status === 200 ? answer.blob() : undefined;
}

/** A browser without voices never says that it is done, so it gets a limit. */
const inTime = (text: string, work: Promise<unknown>) =>
  Promise.race([work, new Promise((done) => setTimeout(done, 3000 + text.length * 150))]);

const played = (on: HTMLAudioElement, blob: Blob) =>
  new Promise<void>((done) => {
    const address = URL.createObjectURL(blob);
    const end = () => {
      URL.revokeObjectURL(address);
      done();
    };
    const once = new AbortController();
    for (const how of ["ended", "pause", "error"])
      on.addEventListener(how, () => (once.abort(), end()), { signal: once.signal });
    on.src = address;
    on.play().catch(() => (once.abort(), end()));
  });

const spoken = (text: string, language: string) =>
  new Promise<void>((done) => {
    if (!globalThis.speechSynthesis) return done();
    const words = new SpeechSynthesisUtterance(text);
    words.lang = language;
    for (const how of ["end", "error"]) words.addEventListener(how, () => done());
    speechSynthesis.speak(words);
  });

/** Reads one sentence after the other, and can be silenced. */
export interface Speaker {
  say: (text: string) => void;
  /** Once all is read. False: it was silenced. */
  done: () => Promise<boolean>;
  silence: () => void;
}

/** With the voice of the server when it has one, and that of the browser if not. */
export function speaker(language: string): Speaker {
  let isSilent = false;
  let line: Promise<unknown> = Promise.resolve();
  const read = async (text: string, ready: Promise<Blob | undefined>) => {
    const blob = await ready;
    if (isSilent) return;
    sound ??= new Audio();
    await (blob ? played(sound, blob) : inTime(text, spoken(text, language)));
  };
  return {
    say(text) {
      const ready = served(text); // asked for while the one before is read
      line = line.then(() => (isSilent ? undefined : read(text, ready)));
    },
    done: () => line.then(() => !isSilent),
    silence() {
      isSilent = true;
      sound?.pause();
      globalThis.speechSynthesis?.cancel();
    },
  };
}
