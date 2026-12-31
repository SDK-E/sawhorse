import { emitKeypressEvents, moveCursor, type Key } from "node:readline";
import { stripVTControlCharacters, styleText } from "node:util";

/** Colors for the terminal. Node leaves them out when the output goes to a file or a pipe. */
export const bold = (text: string): string => styleText("bold", text);
export const dim = (text: string): string => styleText("dim", text);
export const good = (text: string): string => styleText("green", text);
export const bad = (text: string): string => styleText("red", text);

/** Cuts a line to the width of the terminal. A file or a pipe gets all of it. */
export function cut(line: string): string {
  const { isTTY, columns } = process.stdout;
  const over = stripVTControlCharacters(line).length - columns;
  return isTTY && over > 0 ? `${line.slice(0, -over - 1)}…` : line;
}

/** The mark in front of what went well, and of what didn't. */
export const YES = good("✓");
export const NO = bad("✗");

/** Asks to choose one, with the arrows or its number. Takes the first where nobody can answer, as in a script. */
export async function choose(
  question: string,
  lines: readonly (readonly [name: string, says: string])[],
): Promise<string> {
  const { stdin, stdout } = process;
  const first = lines[0]![0];
  if (!stdin.isTTY || !stdout.isTTY) return first;
  const wide = Math.max(...lines.map(([name]) => name.length));
  let at = 0;
  const draw = () => {
    for (const [i, [name, says]] of lines.entries()) {
      const line = `${i === at ? "›" : " "} ${name.padEnd(wide)}  `;
      stdout.write(`\x1b[2K  ${i === at ? good(bold(line)) : line}${dim(says)}\n`);
    }
  };
  console.log(`\n  ${bold(question)} ${dim("Arrows, then Enter")}\n`);
  draw();
  emitKeypressEvents(stdin);
  stdin.setRawMode(true).resume();
  await new Promise<void>((taken) => {
    stdin.on("keypress", function press(typed: string | undefined, { name, ctrl }: Key) {
      if (ctrl && name === "c") process.exit(130);
      const step = { up: -1, k: -1, down: 1, j: 1 }[name ?? ""] ?? 0;
      at = lines[Number(typed) - 1] ? Number(typed) - 1 : (at + step + lines.length) % lines.length;
      moveCursor(stdout, 0, -lines.length);
      draw();
      if (name !== "return" && name !== "enter") return;
      stdin.off("keypress", press).setRawMode(false).pause();
      taken();
    });
  });
  return lines[at]![0];
}

/** What is wrong in bold, and under it what to do. */
export const problemLines = (line: string): string => {
  const [wrong, ...rest] = line.split(/(?<=\.) /);
  return `\n  ${NO} ${bold(wrong!)}\n    ${rest.join(" ")}`;
};
