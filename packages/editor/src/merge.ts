import { getSchema } from "@tiptap/core";
import { MarkdownManager } from "@tiptap/markdown";
import { updateYFragment, yXmlFragmentToProsemirrorJSON } from "@tiptap/y-tiptap";
import { fromBase64, toBase64 } from "lib0/buffer";
import { modifyAwarenessUpdate } from "y-protocols/awareness";
import * as Y from "yjs";
import { extensions, tidied } from "./extensions.ts";

/** A change of a shared text, or all of them in one, as letters: Yjs knows how to put them together, in whatever order they come. */
export type Change = string;

const manager = new MarkdownManager({ extensions });
const schema = getSchema(extensions);
/** Where the editor keeps the text in what is shared. */
export const PLACE = "default";

export const textOf = (bytes: Uint8Array): Change => toBase64(bytes);
export const bytesOf = (change: Change): Uint8Array => fromBase64(change);

/** Several as one. It throws when one of them is none. */
export function joined(changes: readonly Change[]): Change {
  const all = changes.map(bytesOf);
  for (const one of all) Y.decodeUpdate(one);
  return textOf(Y.mergeUpdates(all));
}

const docOf = (change: Change | undefined): Y.Doc => {
  const doc = new Y.Doc();
  if (change) Y.applyUpdate(doc, bytesOf(change));
  return doc;
};

/** The shared text as Markdown. */
export function wordsOf(change: Change): string {
  const json = yXmlFragmentToProsemirrorJSON(docOf(change).getXmlFragment(PLACE));
  return tidied(manager.serialize(json));
}

/** What has to change so that the text says `words`: somebody wrote them elsewhere, in a form or with an agent, when it was as in `base`. Only what differs is touched, so it fits to what others write meanwhile. */
export function outside(base: Change | undefined, words: string): Change {
  const doc = docOf(base);
  const before = Y.encodeStateVector(doc);
  const text = schema.nodeFromJSON(manager.parse(words));
  const known = { mapping: new Map(), isOMark: new Map() };
  updateYFragment(doc, doc.getXmlFragment(PLACE), text, known);
  return textOf(Y.encodeStateAsUpdate(doc, before));
}

/** White words can be read on each of them. */
const COLORS = "#b42318 #a15c07 #3f6212 #047857 #0e7490 #1d4ed8 #6d28d9 #be185d".split(" ");
/** Somebody has the same color on every page. */
const colorOf = (id: string): string =>
  COLORS[[...id].reduce((sum, letter) => (sum * 31 + letter.codePointAt(0)!) % 9973, 7) % 8]!;

/** Somebody who has the text open. */
export interface Someone {
  id: string;
  /** Empty for a guest. */
  name: string;
  color: string;
}
/** Where somebody is in the text, with who they really are. */
export function named(here: Change, id: string, name: string): Change {
  const user: Someone = { id, name, color: colorOf(id) };
  const real = (state: { cursor?: unknown } | null) => state && { cursor: state.cursor, user };
  return textOf(modifyAwarenessUpdate(bytesOf(here), real));
}
