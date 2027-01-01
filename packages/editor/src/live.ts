import type { Asker, Desk } from "./desk.ts";
import { tableOf, type Place } from "./keep.ts";

const HEADERS = {
  "content-type": "text/event-stream",
  "cache-control": "no-store",
  "x-accel-buffering": "no",
};
type Tell = (news: unknown) => void;

/** Says "look again" when the record was changed elsewhere: by a form, or by an agent. */
function watchRecord(
  { machine, wordsIn, look }: Desk,
  place: Place,
  by: Asker,
  say: Tell,
  end: () => void,
) {
  let soon: ReturnType<typeof setTimeout> | undefined;
  const compare = async () => {
    soon = undefined;
    if ((await wordsIn(place, by)) !== (await look(place)).words) say(null);
  };
  const stop = machine.listen(
    `model:${tableOf(place.of)}`,
    () => void (soon ??= setTimeout(() => void compare().catch(end), 300)),
  );
  return () => {
    clearTimeout(soon);
    stop();
  };
}

/** What everybody does to the text, as it comes. `null`: look at all of it. */
export async function live(
  desk: Desk,
  place: Place,
  by: Asker,
  signal: AbortSignal,
): Promise<Response> {
  const { id } = await desk.look(place);
  const stops: (() => void)[] = [];
  const stop = () => stops.splice(0).forEach((one) => one());
  const body = new ReadableStream<Uint8Array>({
    start(stream) {
      const letters = new TextEncoder();
      const send = (line: string) => stream.enqueue(letters.encode(`${line}\n\n`));
      const say: Tell = (news) => send(`data: ${JSON.stringify(news ?? null)}`);
      const end = () => {
        if (stops.length === 0) return;
        stop();
        stream.close();
      };
      const beat = setInterval(() => send(": still here"), 25_000);
      stops.push(
        desk.machine.listen(`editor:${id}`, say),
        watchRecord(desk, place, by, say, end),
        () => clearInterval(beat),
      );
      signal.addEventListener("abort", end);
      say(null);
    },
    cancel: stop,
  });
  return new Response(body, { headers: HEADERS });
}
