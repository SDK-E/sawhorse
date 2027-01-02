const EACH = 100;
const QUIET = 1400;
const NOBODY = 8000;
const LONGEST = 180_000;
const LOUD = 0.01;
/** A door that falls shut isn't a word. */
const WORD = 200;

/** Says from how loud it is when somebody has finished, and when nobody has begun. It learns how loud the room is. */
export function silence(): (level: number, at: number) => "finished" | "nobody" | undefined {
  let room = LOUD / 3;
  let spoken = 0;
  let last = 0;
  return (level, at) => {
    if (level > Math.max(LOUD, room * 3)) {
      spoken += EACH;
      last = at;
    } else room = room * 0.9 + level * 0.1;
    if (spoken < WORD) return at > NOBODY ? "nobody" : undefined;
    return at - last > QUIET || at > LONGEST ? "finished" : undefined;
  };
}

/** Waits until somebody has spoken. `until`: they pressed the button, so what there is counts. */
async function waitFor(sound: AudioContext, stream: MediaStream, until: AbortSignal) {
  const look = sound.createAnalyser();
  sound.createMediaStreamSource(stream).connect(look);
  const wave = new Float32Array(look.fftSize);
  const judge = silence();
  const begun = performance.now();
  while (!until.aborted) {
    await new Promise((done) => setTimeout(done, EACH));
    look.getFloatTimeDomainData(wave);
    const level = Math.sqrt(wave.reduce((sum, one) => sum + one * one, 0) / wave.length);
    const judged = judge(level, performance.now() - begun);
    if (judged) return judged === "finished";
  }
  return true;
}

/** Opens the microphone, and closes it once somebody has finished. Gives nothing when nobody spoke. */
export async function listen(until: AbortSignal): Promise<Blob | undefined> {
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: { echoCancellation: true, noiseSuppression: true },
  });
  const sound = new AudioContext();
  try {
    const recorder = new MediaRecorder(stream);
    const parts: Blob[] = [];
    recorder.addEventListener("dataavailable", ({ data }) => parts.push(data));
    recorder.start();
    const hasSpoken = await waitFor(sound, stream, until);
    await new Promise((done) => {
      recorder.addEventListener("stop", done, { once: true });
      recorder.stop();
    });
    return hasSpoken ? new Blob(parts, { type: recorder.mimeType }) : undefined;
  } finally {
    for (const track of stream.getTracks()) track.stop();
    await sound.close();
  }
}
