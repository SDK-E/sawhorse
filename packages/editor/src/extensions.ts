import Image from "@tiptap/extension-image";
import { TaskItem, TaskList } from "@tiptap/extension-list";
import Paragraph from "@tiptap/extension-paragraph";
import { TableKit } from "@tiptap/extension-table";
import { Markdown } from "@tiptap/markdown";
import StarterKit from "@tiptap/starter-kit";
import { isOurs, isSafe } from "./read.ts";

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
    isOurs(src) ? ["img", { src, alt }] : ["span", { class: "e-picture" }, alt || src],
});

/** All that Markdown can say, so that nothing is lost when a text is opened and saved. */
export const extensions = [
  StarterKit.configure({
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
];
