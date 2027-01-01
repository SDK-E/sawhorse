import { packageName } from "../identity.ts";
import { Problem, attemptBeside } from "../shell.ts";
import { makeProject, must, start, type Packed } from "./project.ts";

/** A project that lies in `trials`, and keeps records with files. */
export const NAME = "letters";
const JSON_SENT = { "content-type": "application/json" };

interface Letter {
  paper: string;
}

/** Writes a letter, as a guest. */
const press = async (at: string): Promise<Letter | undefined> => {
  const answer = await fetch(`${at}/api/actions/post`, {
    method: "POST",
    body: "null",
    headers: JSON_SENT,
  });
  return ((await answer.json()) as { output?: Letter }).output;
};
/** What somebody else gets: whoever asks here comes for the first time. */
const see = async (at: string, { paper }: Letter) => {
  const given = [`/api/files/${paper}`, "/api/models/letter"].map(async (path) => {
    const answer = await fetch(at + path);
    return `${path} gives ${answer.status} ${await answer.text()}`;
  });
  return Promise.all(given);
};

/** Fills a project with the version people have now, goes on with this one, and looks whether all of it is still there for everybody. */
export async function upgrade(cli: string, packed: Packed): Promise<string[]> {
  const folder = await makeProject(cli, NAME, packed);
  const take = async (what: string) =>
    must(NAME, await attemptBeside(folder, "pnpm", "add", `sawhorse@${what}`));
  const during = async <T>(work: (at: string) => Promise<T>): Promise<T> => {
    const running = await start(folder, "dev");
    try {
      return await work(running.at);
    } finally {
      await running.stop();
    }
  };
  await take(`npm:${packageName("sawhorse")}`);
  const before = await during(async (at) => {
    const letter = await press(at);
    if (!letter) throw new Problem(`${NAME}: the version before doesn't keep a letter.`);
    return { letter, seen: await see(at, letter) };
  });
  await take(`file:${packed.file}`);
  return during(async (at) => {
    const now = await see(at, before.letter);
    const other = before.seen.filter((one, n) => one !== now[n]);
    if (!(await press(at))) other.push("the action post gives nothing any more");
    return other.map((one) => `after an upgrade: ${one} before, and now: ${now.join("; ")}`);
  });
}
