import { Extension } from "@tiptap/core";
import Collaboration from "@tiptap/extension-collaboration";
import type { UseEditorOptions } from "@tiptap/react";
import { yCursorPlugin } from "@tiptap/y-tiptap";
import { useEffect, useState, type ReactNode } from "react";
import { ask, useSay } from "sawhorse/react";
import { extensionsFor } from "./extensions.ts";
import { join, type Place, type Standing } from "./line.ts";
import { PLACE, type Someone } from "./merge.ts";
import { Sheet, type SheetProps } from "./writer.tsx";

type Joined = ReturnType<typeof join>;
/** The others, each once, however many pages they have open. */
function othersIn({ awareness }: Joined): Someone[] {
  const all = [...awareness.getStates()]
    .filter(([client, { user }]) => client !== awareness.clientID && user)
    .map(([, { user }]) => user as Someone);
  return [...new Map(all.map((one) => [one.id, one])).values()];
}

/** The sign of somebody else in the text, with their name on it. */
function caretOf({ name, color }: Someone, guest: string): HTMLElement {
  const caret = document.createElement("span");
  caret.className = "e-caret";
  caret.style.setProperty("--e-color", color);
  const label = document.createElement("span");
  label.textContent = name || guest;
  caret.append(label);
  requestAnimationFrame(() => turned(caret, label));
  return caret;
}
/** A name that would stand out of the frame goes to the other side. */
function turned(caret: HTMLElement, label: HTMLElement): void {
  const box = caret.closest(".e-box")?.getBoundingClientRect();
  const { left, right } = label.getBoundingClientRect();
  if (box && (right > box.right || left < box.left)) caret.classList.add("e-turned");
}
const marked = ({ color }: Someone) => ({
  style: `background: color-mix(in srgb, ${color} 22%, transparent)`,
});

function optionsFor({ doc, awareness }: Joined, guest: string): UseEditorOptions {
  const carets = Extension.create({
    name: "carets",
    addProseMirrorPlugins: () => [
      yCursorPlugin(awareness, {
        cursorBuilder: (user) => caretOf(user as unknown as Someone, guest),
        selectionBuilder: (user) => marked(user as unknown as Someone),
      }),
    ],
  });
  const shared = Collaboration.configure({ document: doc, field: PLACE });
  return { extensions: extensionsFor([shared, carets]) };
}

export interface SharedProps extends SheetProps {
  /** Shown until all is there. */
  before: ReactNode;
  place: Place;
  onStanding: (now: Standing) => void;
  onTrouble: (why: string) => void;
  onOthers: (all: Someone[]) => void;
}
/** An editor for a text that others write in at the same moment. */
export function Shared({ before, place, onStanding, onTrouble, onOthers, ...props }: SharedProps) {
  const say = useSay();
  const [options, setOptions] = useState<UseEditorOptions>();
  const { of, record, field } = place;
  useEffect(() => {
    let isOpen = false;
    const standing = (now: Standing) => {
      onStanding(now);
      if (isOpen || now !== "saved") return;
      isOpen = true;
      setOptions(optionsFor(joined, say("Guest")));
    };
    const joined = join({ of, record, field }, { standing, trouble: onTrouble });
    joined.awareness.on("change", () => onOthers(othersIn(joined)));
    return () => {
      setOptions(undefined);
      joined.close();
    };
  }, [of, record, field]);
  const onSent = (file: string) => ask("/api/editor/picture", { ...place, file });
  return options ? <Sheet {...props} {...{ options, onSent }} /> : before;
}
