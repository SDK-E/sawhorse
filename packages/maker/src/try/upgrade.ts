import { packageName } from "../identity.ts";
import { Problem, attemptBeside } from "../shell.ts";
import { makeProject, must, start, type Packed, type Running } from "./project.ts";

/** A project that lies in `trials`, and keeps what people write: for everybody, and for themselves. */
export const NAME = "letters";
const MAIL = "ana@example.com";
/** What the actions of that project write. */
const SAID = {
  letter: "See you on Sunday.",
  note: "Only for me.",
  corrected: "Only for me, later.",
};

/** What one of its actions gave: the record, and its file. */
interface Kept {
  id: string;
  paper: string;
}
type Ask = (path: string, body?: unknown) => Promise<{ status: number; text: string }>;
/** Somebody with a browser of their own, which keeps its cookies. The project may begin again at another address. */
function somebody(): { at: string; ask: Ask } {
  const jar = new Map<string, string>();
  const one = {
    at: "",
    async ask(path: string, body?: unknown) {
      const cookie = [...jar].map(([name, value]) => `${name}=${value}`).join("; ");
      const headers = { cookie, origin: one.at, "content-type": "application/json" };
      const sends = body !== undefined && { method: "POST", body: JSON.stringify(body) };
      const answer = await fetch(one.at + path, { headers, ...sends });
      for (const line of answer.headers.getSetCookie()) {
        const [, name = "", value = ""] = /^([^=]+)=([^;]*)/.exec(line) ?? [];
        jar.set(name, value);
      }
      return { status: answer.status, text: await answer.text() };
    },
  };
  return one;
}

/** Signs in with the code that stands in the log while nobody sends mail. */
async function signedIn({ at, said }: Running) {
  const one = Object.assign(somebody(), { at });
  const before = said().length;
  await one.ask("/api/auth/email-otp/send-verification-otp", { email: MAIL, type: "sign-in" });
  const code = () => /\b\d{6}\b/.exec(said().slice(before))?.[0];
  for (let wait = 0; wait < 40 && !code(); wait++) await new Promise((go) => setTimeout(go, 100));
  await one.ask("/api/auth/sign-in/email-otp", { email: MAIL, otp: code() });
  return one;
}

/** Runs an action and gives what it gave. */
async function press(ask: Ask, action: string, input: unknown = null): Promise<Kept> {
  const { status, text } = await ask(`/api/actions/${action}`, input);
  const { output } = (status === 200 ? JSON.parse(text) : {}) as { output?: Kept };
  if (!output) throw new Problem(`the action ${action} gives ${status} ${text}`);
  return output;
}

interface Filled {
  letter: Kept;
  note: Kept;
  /** Signed in before the upgrade, and not again. */
  person: ReturnType<typeof somebody>;
}
async function fill(running: Running): Promise<Filled> {
  const person = await signedIn(running);
  const letter = await press(Object.assign(somebody(), { at: running.at }).ask, "post");
  return { letter, note: await press(person.ask, "keep"), person };
}

/** Whether everybody sees what is theirs, and nobody what isn't. Gives what is wrong. */
async function look(running: Running, { letter, note, person }: Filled): Promise<string[]> {
  const stranger = Object.assign(somebody(), { at: running.at });
  person.at = running.at;
  const again = await signedIn(running);
  const wrong: string[] = [];
  const sees = async (who: string, { ask }: { ask: Ask }, path: string, part: string) => {
    const { status, text } = await ask(path);
    if (status !== 200 || !text.includes(part))
      wrong.push(`${who} asks for ${path} and gets ${status} ${text.slice(0, 300)}`);
  };
  await sees("a stranger", stranger, "/api/models/letter", letter.id);
  await sees("a stranger", stranger, `/api/files/${letter.paper}`, SAID.letter);
  await sees("a stranger", stranger, "/api/search?text=sunday", letter.id);
  for (const [who, one] of [
    ["somebody who was signed in", person],
    ["somebody who signs in again", again],
  ] as const) {
    await sees(who, one, "/api/models/note", note.id);
    await sees(who, one, `/api/files/${note.paper}`, SAID.note);
  }
  for (const path of ["/api/models/note", `/api/files/${note.paper}`]) {
    const { text } = await stranger.ask(path);
    if (text.includes(note.id) || text.includes(SAID.note))
      wrong.push(`a stranger sees at ${path} what isn't theirs`);
  }
  return wrong;
}

/** Writes as both, and changes what was there. */
async function write(running: Running, { note, person }: Filled): Promise<void> {
  const more = await fill(running);
  await press(person.ask, "correct", { id: note.id, text: SAID.corrected });
  const { text } = await person.ask("/api/models/note");
  for (const part of [SAID.corrected, more.note.id])
    if (!text.includes(part)) throw new Problem(`what was written isn't there: ${part}`);
}

/** People go on from the version before, or after a long time from the first that was public: then all that changed meanwhile comes at once. */
const FROM: Readonly<Record<string, readonly string[]>> = { sawhorse: ["latest", "0.59.5"] };

/** Goes on with this version in a project that older ones filled, and gives what no longer works there. */
export async function upgrade(cli: string, packed: Packed): Promise<string[]> {
  const from = FROM[packed.part] ?? ["latest"];
  return (await Promise.all(from.map(async (one) => upgradeFrom(one, cli, packed)))).flat();
}

/** Fills a project with one version, goes on with this one, and looks whether all of it is still there for everybody. */
async function upgradeFrom(from: string, cli: string, packed: Packed): Promise<string[]> {
  const folder = await makeProject(cli, NAME, undefined, `${NAME}-${from.replaceAll(".", "-")}`);
  const name = packed.part === "sawhorse" ? "sawhorse" : packageName(packed.part);
  const take = async (what: string) =>
    must(NAME, await attemptBeside(folder, "pnpm", "add", `${name}@${what}`));
  const during = async <T>(when: string, work: (running: Running) => Promise<T>): Promise<T> => {
    const running = await start(folder, "dev");
    try {
      return await work(running);
    } catch (error) {
      throw new Problem(`${when}: ${(error as Error).message}`);
    } finally {
      await running.stop();
    }
  };
  await take(`npm:${packageName(packed.part)}@${from}`);
  const filled = await during(`filled by ${from}`, async (running) => {
    const all = await fill(running);
    const wrong = await look(running, all);
    if (wrong.length > 0) throw new Problem(wrong.join("\n"));
    return all;
  });
  await take(`file:${packed.file}`);
  return during(`after an upgrade from ${from}`, async (running) => {
    const wrong = await look(running, filled);
    if (wrong.length === 0) await write(running, filled);
    return wrong.map((one) => `${NAME}, after an upgrade from ${from}: ${one}`);
  });
}
