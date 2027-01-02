import { fork, type ChildProcess } from "node:child_process";
import { createRequire } from "node:module";
import { dirname, join, sep } from "node:path";
import { fileURLToPath } from "node:url";

/** What goes into the room. */
export interface Asked {
  command: string;
  files?: Record<string, string | Uint8Array> | undefined;
  /** Files to bring out again. */
  keep?: readonly string[] | undefined;
}
/** What comes out of it. */
export interface Given {
  /** What was printed. */
  output: string;
  /** What went wrong, in the words of the program. */
  errors: string;
  /** 0: all went well. */
  code: number;
  files: Record<string, Uint8Array>;
}
/** What one room may take. */
export interface RoomLimits {
  /** How long one command may take, in seconds. Left out: 30. */
  seconds?: number | undefined;
  /** How much memory the room may take, in megabytes. Left out: 1,024. */
  memory?: number | undefined;
}

const isSource = import.meta.url.endsWith(".ts");
const beside = (name: string) => new URL(`${name}.${isSource ? "ts" : "js"}`, import.meta.url);
// Programs of their own, with names nobody else has: in a built project they stand beside its server.
const INSIDE = fileURLToPath(beside("sandbox-inside"));
const THREADS = fileURLToPath(beside("sandbox-threads"));
/** All it may read: its own two programs, and the folder its packages lie in. */
function readable(): string[] {
  const found = createRequire(import.meta.url).resolve("just-bash");
  const folder = `${sep}node_modules${sep}`;
  const top = found.slice(0, found.indexOf(folder) + folder.length - 1);
  return [INSIDE, THREADS, top, join(dirname(top), "package.json")];
}

/** The outer wall: Node itself refuses files, programs, addresses and ways to write, also to what broke out of the inner one. In the environment, so that they also hold for its threads. */
export const walls = (): { NODE_OPTIONS: string } => ({
  NODE_OPTIONS: [
    "--permission",
    "--allow-worker",
    `--require=${JSON.stringify(THREADS).slice(1, -1)}`,
    "--no-warnings",
    ...readable().map((path) => JSON.stringify(`--allow-fs-read=${path}`)),
  ].join(" "),
});

const OVER = 77;
/** A room of its own: another process, without keys, network or a way to write. */
export class Room {
  readonly #limits: Required<{ [K in keyof RoomLimits]: number }>;
  #inside: ChildProcess | undefined;
  #last: Promise<unknown> = Promise.resolve();

  constructor({ seconds = 30, memory = 1024 }: RoomLimits = {}) {
    this.#limits = { seconds, memory };
  }

  get isOpen(): boolean {
    return this.#inside !== undefined;
  }

  close(): void {
    this.#inside?.kill("SIGKILL");
    this.#inside = undefined;
  }

  /** One after the other. The files stay from one to the next. */
  run(asked: Asked, signal?: AbortSignal): Promise<Given> {
    const mine = this.#last.then(() => this.#ask(asked, signal));
    this.#last = mine.catch(() => {});
    return mine;
  }

  #open(): ChildProcess {
    const { seconds, memory } = this.#limits;
    const inside = fork(INSIDE, [String(memory), String(seconds)], {
      execArgv: [`--max-old-space-size=${memory}`],
      env: walls(),
      serialization: "advanced",
      stdio: ["ignore", "ignore", "pipe", "ipc"],
    });
    inside.unref();
    inside.channel?.unref();
    return inside;
  }

  #ask(asked: Asked, signal: AbortSignal | undefined): Promise<Given> {
    signal?.throwIfAborted();
    const inside = (this.#inside ??= this.#open());
    const { seconds, memory } = this.#limits;
    return new Promise((done, fail) => {
      let said = "";
      const hear = (words: Buffer) => void (said = `${said}${words}`.slice(-2000));
      const end = (errors: string) => {
        leave();
        this.close();
        done({ output: "", errors, code: 1, files: {} });
      };
      const late = setTimeout(
        () => end(`It took longer than ${seconds} seconds and was stopped. ${GONE}`),
        (seconds + 5) * 1000,
      );
      const answered = (given: Given) => {
        leave();
        done(given);
      };
      const ended = (code: number | null) =>
        end(
          code === OVER || /heap out of memory/.test(said)
            ? `It took more than ${memory} MB of memory and was stopped. ${GONE}`
            : `The room fell in. ${GONE} ${said}`.trimEnd(),
        );
      const stop = () => {
        leave();
        this.close();
        fail(signal!.reason as Error);
      };
      const leave = () => {
        clearTimeout(late);
        inside.off("message", answered).off("exit", ended);
        inside.stderr?.off("data", hear);
        signal?.removeEventListener("abort", stop);
      };
      inside.on("message", answered).on("exit", ended);
      inside.stderr?.on("data", hear);
      signal?.addEventListener("abort", stop);
      inside.send(asked);
    });
  }
}
const GONE = "The files in the room are gone.";

/** Runs it in a room of its own and gives what came out. Not for an agent: that gets `sandbox()`. */
export async function runCode(
  asked: Asked & RoomLimits & { signal?: AbortSignal },
): Promise<Given> {
  const room = new Room(asked);
  try {
    return await room.run(
      { command: asked.command, files: asked.files, keep: asked.keep },
      asked.signal,
    );
  } finally {
    room.close();
  }
}
