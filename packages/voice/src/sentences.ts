/** Without the marks of Markdown, which nobody says. */
const plain = (text: string): string =>
  text
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/^\s*(?:#+|>|[-*+])\s+/gm, "")
    .replace(/https?:\/\/(?:www\.)?([^\s/]+)\S*/g, "$1")
    .replace(/[*_`~]+/g, "")
    .replace(/\s*\|\s*/g, ", ")
    .replace(/^[,\s]+|[,\s]+$/g, "");

const isSaid = (text: string): boolean => /[\p{L}\p{N}]/u.test(text);

/** Cuts a text that grows into sentences, each given once it is whole. Code is left out. */
export function sentences(language?: string): (text: string, isOver: boolean) => string[] {
  const cutter = new Intl.Segmenter(language || undefined, { granularity: "sentence" });
  let read = "";
  let isCode = false;
  return (text, isOver) => {
    const at = text.indexOf(read);
    if (at < 0) read = ""; // it began to say something else
    const rest = text.slice(at < 0 ? 0 : at + read.length);
    const all: string[] = [];
    for (const { segment } of cutter.segment(rest)) {
      // A question mark inside an address ends nothing.
      const isWhole = /[\s。！？]$/.test(all.at(-1) ?? " ");
      if (isWhole) all.push(segment);
      else all.push(all.pop()! + segment);
    }
    const whole = isOver ? all : all.slice(0, -1);
    read = at < 0 ? whole.join("") : text.slice(at, at + read.length) + whole.join("");
    return whole
      .filter((one) => {
        const isFence = one.trimStart().startsWith("```");
        if (isFence) isCode = !isCode;
        return !isFence && !isCode;
      })
      .map(plain)
      .filter(isSaid);
  };
}
