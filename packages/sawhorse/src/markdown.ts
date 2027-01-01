import { Marked } from "marked";

/** The lines at the top of a file between two `---`, such as `title: Our terms`. */
const FRONT_MATTER = /^---\r?\n([\s\S]*?)\r?\n---\r?\n/;
const words = new Marked({
  renderer: {
    heading({ tokens, depth, text }) {
      const id = text
        .toLowerCase()
        .replace(/[^\p{L}\d]+/gu, "-")
        .replace(/^-|-$/g, "");
      return `<h${depth} id="${id}">${this.parser.parseInline(tokens)}</h${depth}>\n`;
    },
  },
});

/** The code of a React component that shows a Markdown file. It is made here, so the browser needs no Markdown parser. */
export function markdownModule(file: string, isPage: boolean): string {
  const above = (FRONT_MATTER.exec(file)?.[1] ?? "").matchAll(/^(\w+):[ \t]*(.*?)\r?$/gm);
  const about = Object.fromEntries([...above].map(([, name, said]) => [name, said]));
  const html = JSON.stringify(words.parse(file.replace(FRONT_MATTER, "")));
  const text = `jsx("div", { className: "s-words", dangerouslySetInnerHTML: { __html: ${html} } })`;
  return `import { jsx } from "sawhorse/jsx-runtime";
import { Page } from "sawhorse/react";
export const about = ${JSON.stringify(about)};
export default () => ${isPage ? `jsx(Page, { title: about.title, description: about.description, children: ${text} })` : text};`;
}
