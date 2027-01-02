import { EditorContent, useEditor, useEditorState } from "@tiptap/react";
import type { Editor, UseEditorOptions } from "@tiptap/react";
import { useEffect, useImperativeHandle, useRef, useState, type Ref } from "react";
import { StatusText } from "sawhorse/react";
import { extensions, tidied } from "./extensions.ts";
import { filesIn } from "./read.ts";
import { LinkLine, PictureLine } from "./lines.tsx";
import { again, copiedIn, picturesIn, usePictures } from "./pictures.ts";
import { Tools } from "./tools.tsx";

const markdown = { contentType: "markdown" } as const;
/** Such as a chatbot writes, or a file of a programmer. */
const IS_MARKDOWN = /^(#{1,6} |[-*+] |\d+\. |> |```)|\*\*\S.*?\S?\*\*|\[[^\]\n]+\]\([^)\s]+\)/m;

export interface SheetProps {
  /** For whoever hears the page: what names it, and what is said below it. */
  names: { labelledby: string; describedby: string };
  invalid: boolean;
  /** Pictures may be put into it. */
  pictures: boolean;
}
interface SheetMore {
  options: UseEditorOptions;
  /** Pictures are on their way, or all are there: then it is undefined. */
  onSending?: (sending: Promise<void> | undefined) => void;
  onSent?: (id: string) => Promise<unknown>;
  /** The editor that is at work now. React may have made another one before. */
  ref?: Ref<Editor>;
}
const saidOf = ({ labelledby, describedby }: SheetProps["names"], invalid: boolean) => ({
  class: "s-words",
  role: "textbox",
  "aria-multiline": "true",
  "aria-labelledby": labelledby,
  "aria-describedby": describedby,
  "aria-invalid": String(invalid),
});
/** Text that can be written in, with its tools above it. */
export function Sheet({ names, invalid, pictures, options, ...on }: SheetProps & SheetMore) {
  const [linking, setLinking] = useState(false);
  const sends = usePictures(
    () => editor,
    () => on.onSending?.(sends.sending.current),
    on.onSent,
  );
  const editor: Editor = useEditor({
    ...options,
    editorProps: {
      attributes: saidOf(names, invalid),
      handleKeyDown: (_, { key, metaKey, ctrlKey }) => {
        const isLink = key === "k" && (metaKey || ctrlKey);
        if (isLink) setLinking(true);
        return isLink;
      },
      handleDrop: (view, { clientX: left, clientY: top, dataTransfer }, _, isMoved) => {
        const dropped = pictures && !isMoved ? picturesIn(dataTransfer) : [];
        sends.send(dropped, view.posAtCoords({ left, top })?.pos);
        return dropped.length > 0;
      },
      handlePaste: (_, { clipboardData }) => {
        const said = ["text/html", "text/plain"].map((type) => clipboardData?.getData(type));
        for (const id of filesIn(said.join(" "))) void on.onSent?.(id).catch(() => undefined);
        const copied = pictures ? copiedIn(clipboardData) : [];
        sends.send(copied);
        if (copied.length > 0) return true;
        const text = clipboardData?.getData("text/plain") ?? "";
        if (clipboardData?.getData("text/html") || !IS_MARKDOWN.test(text)) return false;
        return !editor.isActive("codeBlock") && editor.commands.insertContent(text, markdown);
      },
    },
  });
  useImperativeHandle(on.ref, () => editor);
  const onPicture = useEditorState({ editor, selector: () => editor.isActive("image") });
  return (
    <>
      <div className="e-tools">
        <Tools
          {...{ editor, ...(pictures && { send: sends.send }) }}
          onLink={() => setLinking(!linking)}
        />
        {linking && <LinkLine {...{ editor }} onClose={() => setLinking(false)} />}
        {pictures && onPicture && <PictureLine {...{ editor }} isNew={sends.isNew} />}
        <StatusText status={sends.status} />
      </div>
      <EditorContent {...{ editor }} className="e-text" onErrorCapture={again} />
    </>
  );
}

export interface WriterProps extends SheetProps {
  /** Left out while the form waits for a picture. */
  value: string | undefined;
  onChange: (value: string) => void;
  /** What the text will be when its pictures are there. */
  onWait?: ((value: Promise<string>) => void) | undefined;
}
/** The editor of a form. It is loaded when a form shows it, so other pages stay small. */
export function Writer({ value, onChange, onWait, ...props }: WriterProps) {
  const last = useRef(value ?? "");
  const waits = useRef<Promise<void>>(undefined);
  const tell = () =>
    waits.current && onWait
      ? onWait(waits.current.then(() => last.current))
      : onChange(last.current);
  const made = useRef<Editor>(null);
  // The form was emptied, or filled from elsewhere.
  useEffect(() => {
    if (value === undefined || value === last.current) return;
    last.current = value;
    made.current?.commands.setContent(value, { ...markdown, emitUpdate: false });
  }, [value]);
  const options: UseEditorOptions = {
    extensions,
    content: last.current,
    ...markdown,
    onUpdate: ({ editor }) => {
      last.current = editor.isEmpty ? "" : tidied(editor.getMarkdown());
      tell();
    },
  };
  const onSending = (sending: Promise<void> | undefined) => {
    waits.current = sending;
    tell();
  };
  return <Sheet {...props} {...{ options, onSending }} ref={made} />;
}
