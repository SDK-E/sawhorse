import type { Extensions } from "@tiptap/core";
import Image from "@tiptap/extension-image";
import { TaskItem, TaskList } from "@tiptap/extension-list";
import Paragraph from "@tiptap/extension-paragraph";
import { TableKit } from "@tiptap/extension-table";
import { Markdown } from "@tiptap/markdown";
import StarterKit from "@tiptap/starter-kit";
import { isOurs, isSafe, sized } from "./read.ts";

/** What makes a heading, a list or a line of a line's beginning. In the middle of one they are only signs. */
const BEGINS = /^[ \t]*(?:(#{1,6}|[-+]|\d{1,9}[.)])(?=\s|$)|([-=~]+)(?=[-=~\s]*$))/gm;
/** "1. May" that somebody wrote as words stays words, and is no list when it is opened again. */
export const guarded = (words: string): string =>
  words.replaceAll(BEGINS, (begin) => begin.trimStart().replace(/([^\d])/, "\\$1"));

const Words = Paragraph.extend({
  renderMarkdown(node, helpers, context) {
    return guarded(this.parent!(node, helpers, context));
  },
});

/** A picture from elsewhere stands there by its name, and isn't asked for. */
const Picture = Image.extend({
  renderHTML: ({ HTMLAttributes: { src = "", alt } }) =>
    isOurs(src) ? ["img", { src: sized(src), alt }] : ["span", { class: "e-picture" }, alt || src],
});

/** All that Markdown can say, so that nothing is lost when a text is opened and saved. Who writes with others takes back only what is their own, and brings another way for it. */
export const extensionsFor = (others: Extensions = []): Extensions => [
  StarterKit.configure({
    ...(others.length > 0 && { undoRedo: false }),
    paragraph: false,
    underline: false, // Markdown has no sign for it
    link: {
      openOnClick: false,
      defaultProtocol: "https",
      isAllowedUri: isSafe,
      HTMLAttributes: { target: null, rel: null },
    },
  }),
  Words,
  Picture.configure({ inline: true }),
  TaskList,
  TaskItem.configure({ nested: true }),
  TableKit,
  Markdown,
  ...others,
];
export const extensions = extensionsFor();

/** An empty line at the end is where one goes on writing. It belongs to the editor, not to the text. */
export const tidied = (markdown: string): string =>
  markdown.replace(/^(?:\s|&nbsp;)+|(?:\s|&nbsp;)+$/g, "");
