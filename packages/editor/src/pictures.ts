import type { Editor } from "@tiptap/react";
import { useRef, useState, type SyntheticEvent } from "react";
import { isOurs } from "./read.ts";
import { sendFile, useSay, type Status } from "sawhorse/react";

export const picturesIn = (data: DataTransfer | null): File[] =>
  [...(data?.files ?? [])].filter(({ type }) => type.startsWith("image/"));

/** What was copied is a picture, and not words of which a program also made a picture. */
export function copiedIn(data: DataTransfer | null): File[] {
  const page = new DOMParser().parseFromString(data?.getData("text/html") ?? "", "text/html");
  return page.body.textContent?.trim() ? [] : picturesIn(data);
}

const tries = new WeakMap<EventTarget, number>();
/** A picture that somebody else just put into a shared text can be opened a few seconds later, once the text is saved. */
export function again({ target }: SyntheticEvent): void {
  const picture = target as HTMLImageElement;
  const src = picture.getAttribute("src") ?? "";
  const tried = tries.get(picture) ?? 0;
  tries.set(picture, tried + 1);
  if (tried < 10 && isOurs(src)) setTimeout(() => picture.setAttribute("src", src), 3000);
}

/** Puts it there and chooses it, so that one can say what is on it. */
function insert(editor: Editor, src: string, at = editor.state.selection.to): void {
  const place = Math.min(at, editor.state.doc.content.size);
  const picture = { type: "image", attrs: { src, alt: "" } };
  editor.chain().insertContentAt(place, picture, { updateSelection: true }).run();
  const { doc, selection } = editor.state;
  const before = selection.from - 1;
  if (doc.nodeAt(before)?.type.name === "image") editor.commands.setNodeSelection(before);
}

export interface Pictures {
  status: Status | undefined;
  /** Somebody just put the one that is chosen there. */
  isNew: boolean;
  /** Over when all that were sent stand in the text. */
  sending: { readonly current: Promise<void> | undefined };
  send: (files: File[], at?: number) => void;
}
/** Sends pictures, one after the other, and puts each into the text when it is there. */
export function usePictures(
  editorNow: () => Editor,
  onSending: () => void,
  /** Before it stands in the text. */
  onSent?: (id: string) => Promise<unknown>,
): Pictures {
  const say = useSay();
  const [status, setStatus] = useState<Status>();
  const [isNew, setNew] = useState(false);
  const sending = useRef<Promise<void>>(undefined);
  const put = async (file: File, at?: number): Promise<void> => {
    const tell = (said: string) => setStatus({ text: `${file.name}: ${said}`, loading: true });
    tell("0 %");
    const id = await sendFile(file, {
      picture: true,
      onProgress: (part) =>
        tell(part === undefined ? say("waits for a connection") : `${Math.floor(part * 100)} %`),
    });
    await onSent?.(id);
    const editor = editorNow();
    if (editor.isDestroyed) return;
    setNew(true);
    insert(editor, `/api/files/${id}`, at);
  };
  const send = (files: File[], at?: number): void => {
    if (files.length === 0) return;
    const before = sending.current ?? Promise.resolve();
    const all = files
      .reduce((last, file) => last.then(() => put(file, at)), before)
      .then(
        () => setStatus(undefined),
        ({ message }: Error) => setStatus({ text: message, urgent: true }),
      );
    const mine = all.finally(() => {
      if (sending.current !== mine) return;
      sending.current = undefined;
      onSending();
    });
    sending.current = mine;
    onSending();
  };
  return { status, isNew, sending, send };
}
