import { join } from "node:path";
import { createInterface } from "node:readline";
import { Recoverable, start } from "node:repl";
import { Script } from "node:vm";
import { withProject } from "./ask.ts";

/** `sawhorse seed`: fills the development data, as src/seed.ts says. */
export const seed = (root: string, fresh: boolean): Promise<number> =>
  withProject(root, async (ask) => {
    const { made } = await ask<{ made: Record<string, number> }>("/_dev/workshop/seed", { fresh });
    const all = Object.entries(made).filter(([, many]) => many !== 0);
    for (const [name, many] of all) console.log(`  ${String(many).padStart(5)}  ${name}`);
    if (all.length === 0) console.log("  Nothing is new.");
    return 0;
  });

/** The syntax error in this code, or nothing. */
function troubleIn(code: string): string {
  try {
    void new Script(code);
    return "";
  } catch (error) {
    return (error as Error).message;
  }
}
/** Whether a line isn't finished and goes on in the next one. An empty line ends it. */
const isOpen = (text: string): boolean =>
  !text.endsWith("\n\n") &&
  troubleIn(`async () => { ${text}\n }`) !== "" &&
  /end of input|Unterminated template|missing \)/.test(troubleIn(`async () => { ${text}`));

/** `sawhorse console`: runs lines with what is in the project, or a single one. */
export const workbench = (root: string, line: string): Promise<number> =>
  withProject(root, async (ask) => {
    /** Prints the value of a line. Gives whether it went well. */
    const show = async (text: string): Promise<number> => {
      const colors = process.stdout.isTTY === true;
      const { shown, trouble } = await ask<{ shown?: string; trouble?: string }>(
        "/_dev/workshop/console",
        { line: text, colors },
      );
      if (trouble) console.error(`✗ ${trouble}`);
      else if (shown) console.log(shown);
      return trouble ? 1 : 0;
    };
    if (line) return show(line);
    if (!process.stdin.isTTY) return each(show);
    const repl = start({
      prompt: "> ",
      ignoreUndefined: true,
      eval(text, _context, _file, done) {
        if (isOpen(text)) return done(new Recoverable(new SyntaxError()), undefined);
        void show(text).then(
          () => done(null, undefined),
          (error: Error) => done(error, undefined),
        );
      },
    });
    repl.setupHistory(join(root, ".sawhorse/lines"), () => {});
    return new Promise((over) => repl.once("exit", () => over(0)));
  });

/** Lines from a file or another program: one after the other, until one goes wrong. */
async function each(show: (text: string) => Promise<number>): Promise<number> {
  let text = "";
  for await (const line of createInterface({ input: process.stdin })) {
    text += `${line}\n`;
    if (isOpen(text)) continue;
    if (await show(text)) return 1;
    text = "";
  }
  return 0;
}
