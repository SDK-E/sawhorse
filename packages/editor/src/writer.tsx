import { EditorContent, useEditor, type Editor } from "@tiptap/react";
import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { Button, useSay } from "sawhorse/react";
import { extensions } from "./extensions.ts";
import { Tools } from "./tools.tsx";

const markdown = { contentType: "markdown" } as const;
/** Such as a chatbot writes, or a file of a programmer. */
const IS_MARKDOWN = /^(#{1,6} |[-*+] |\d+\. |> |```)|\*\*\S.*?\S?\*\*|\[[^\]\n]+\]\([^)\s]+\)/m;

/** "example.com" and "ana@example.com" are enough. */
function wholeOf(address: string): string {
  const typed = address.trim();
  if (!typed || /^([a-z][a-z\d+.-]*:|[/#])/i.test(typed)) return typed;
  return /^[^\s/@]+@[^\s/@]+$/.test(typed) ? `mailto:${typed}` : `https://${typed}`;
}

interface LinkLineProps {
  editor: Editor;
  onClose: () => void;
}
/** Where one writes the address of a link. Empty, it takes the link away. */
function LinkLine({ editor, onClose }: LinkLineProps) {
  const say = useSay();
  const [address, setAddress] = useState<string>(editor.getAttributes("link")["href"] ?? "");
  const set = () => {
    const href = wholeOf(address);
    const go = editor.chain().focus().extendMarkRange("link");
    if (!href) go.unsetLink().run();
    else if (!editor.state.selection.empty || editor.isActive("link")) go.setLink({ href }).run();
    else go.insertContent({ type: "text", text: address.trim(), marks: [linked(href)] }).run();
    onClose();
  };
  const press = (event: KeyboardEvent) => {
    if (event.key !== "Enter" && event.key !== "Escape") return;
    event.preventDefault(); // or the form around it would be sent
    event.stopPropagation();
    if (event.key === "Enter") return set();
    onClose();
    editor.commands.focus();
  };
  return (
    <div className="e-link">
      <input
        autoFocus
        inputMode="url"
        placeholder="https://"
        aria-label={say("Address of the link")}
        value={address}
        onChange={({ target }) => setAddress(target.value)}
        onKeyDown={press}
      />
      <Button variant="ghost" onPress={set}>
        {say(address.trim() ? "Link" : "No link")}
      </Button>
    </div>
  );
}
const linked = (href: string) => ({ type: "link", attrs: { href } });

export interface WriterProps {
  value: string;
  onChange: (value: string) => void;
  /** For whoever hears the page: what names it, and what is said below it. */
  names: { labelledby: string; describedby: string };
  invalid: boolean;
}
/** The editor itself. It is loaded when a form shows it, so other pages stay small. */
export function Writer({ value, onChange, names, invalid }: WriterProps) {
  const [linking, setLinking] = useState(false);
  const last = useRef(value);
  const editor: Editor = useEditor({
    extensions,
    content: value,
    ...markdown,
    onUpdate: ({ editor: now }) => {
      last.current = now.isEmpty ? "" : now.getMarkdown().trim();
      onChange(last.current);
    },
    editorProps: {
      attributes: {
        class: "s-words",
        role: "textbox",
        "aria-multiline": "true",
        "aria-labelledby": names.labelledby,
        "aria-describedby": names.describedby,
        "aria-invalid": String(invalid),
      },
      handleKeyDown: (_, { key, metaKey, ctrlKey }) => {
        const isLink = key === "k" && (metaKey || ctrlKey);
        if (isLink) setLinking(true);
        return isLink;
      },
      handlePaste: (_, { clipboardData }) => {
        const text = clipboardData?.getData("text/plain") ?? "";
        if (clipboardData?.getData("text/html") || !IS_MARKDOWN.test(text)) return false;
        return !editor.isActive("codeBlock") && editor.commands.insertContent(text, markdown);
      },
    },
  });
  // The form was emptied, or filled from elsewhere.
  useEffect(() => {
    if (value === last.current) return;
    last.current = value;
    editor.commands.setContent(value, { ...markdown, emitUpdate: false });
  }, [editor, value]);
  return (
    <>
      <div className="e-tools">
        <Tools {...{ editor }} onLink={() => setLinking(!linking)} />
        {linking && <LinkLine {...{ editor }} onClose={() => setLinking(false)} />}
      </div>
      <EditorContent {...{ editor }} className="e-text" />
    </>
  );
}
