import { createRequire } from "node:module";
import { Worker } from "node:worker_threads";
import type { RenderOptions } from "takumi-pdf";

/** Draws one after the other, in a thread of its own: a report of a hundred pages takes seconds, and the server goes on answering. */
const SCRIPT = `
const { parentPort, workerData } = require("node:worker_threads");
const { render } = require(workerData);
let last = Promise.resolve();
parentPort.on("message", ({ id, body, options }) => {
  last = last.then(() => render(body, options)).then(
    (file) => parentPort.postMessage({ id, file }),
    (error) => parentPort.postMessage({ id, error: String(error?.message ?? error) }),
  );
});`;
/** Nobody asked for a paper in this time, in milliseconds: then the thread ends and gives its memory back. */
const QUIET = 60_000;

interface Said {
  id: number;
  file?: Uint8Array;
  error?: string;
}
interface Thread {
  worker: Worker;
  waiting: Map<number, PromiseWithResolvers<Uint8Array>>;
  quiet?: NodeJS.Timeout;
}
let thread: Thread | undefined;
let asked = 0;

function begin(): Thread {
  const path = createRequire(import.meta.url).resolve("takumi-pdf");
  const worker = new Worker(SCRIPT, { eval: true, workerData: path });
  const made: Thread = { worker, waiting: new Map() };
  const end = (error: Error) => {
    if (thread === made) thread = undefined;
    for (const one of made.waiting.values()) one.reject(error);
    made.waiting.clear();
  };
  worker.on("error", end);
  worker.on("exit", () => end(new Error("The thread that draws papers ended.")));
  worker.on("message", ({ id, file, error }: Said) => {
    const one = made.waiting.get(id);
    made.waiting.delete(id);
    if (file) one?.resolve(file);
    else one?.reject(new Error(error));
    if (made.waiting.size) return;
    // A program that has nothing else to do may end.
    worker.unref();
    made.quiet = setTimeout(() => void worker.terminate(), QUIET).unref();
  });
  return made;
}

/** Draws this HTML. */
function render(body: string, options: RenderOptions): Promise<Uint8Array> {
  const { worker, waiting, quiet } = (thread ??= begin());
  clearTimeout(quiet);
  const id = ++asked;
  const one = Promise.withResolvers<Uint8Array>();
  waiting.set(id, one);
  worker.ref();
  worker.postMessage({ id, body, options }, []);
  return one.promise;
}

const warned = new Set<string>();
/** Draws it, also when no font has one of its letters: a paper with a gap is better than none, and the log says what is missing. */
export async function draw(body: string, options: RenderOptions): Promise<Uint8Array> {
  try {
    return await render(body, options);
  } catch (error) {
    const said = (error as Error).message;
    const [, letters] = /^No font the text can use draws (.+?)\. Check/.exec(said) ?? [];
    if (!letters) throw error;
    if (!warned.has(letters))
      console.warn(`  A paper has letters that no font of it draws: ${letters}. See fonts.`);
    warned.add(letters);
    // An archive allows no sign in the place of a letter.
    return render(body, {
      ...options,
      uncoveredText: options.pdfa ? "blank" : "placeholder",
    } as RenderOptions);
  }
}
