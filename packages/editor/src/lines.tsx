import type { Editor } from "@tiptap/react";
import { useState, type InputHTMLAttributes, type KeyboardEvent } from "react";
import { Button, useSay } from "sawhorse/react";

/** "example.com" and "ana@example.com" are enough. */
function wholeOf(address: string): string {
  const typed = address.trim();
  if (!typed || /^([a-z][a-z\d+.-]*:|[/#])/i.test(typed)) return typed;
  return /^[^\s/@]+@[^\s/@]+$/.test(typed) ? `mailto:${typed}` : `https://${typed}`;
}

interface LineProps extends InputHTMLAttributes<HTMLInputElement> {
  onEnter: () => void;
  onLeave: () => void;
}
/** One line below the tools. Enter in it doesn't send the form around it. */
function Line({ onEnter, onLeave, children, ...input }: LineProps) {
  const press = (event: KeyboardEvent) => {
    if (event.key !== "Enter" && event.key !== "Escape") return;
    event.preventDefault();
    event.stopPropagation();
    (event.key === "Enter" ? onEnter : onLeave)();
  };
  return (
    <div className="e-link">
      <input {...input} onKeyDown={press} />
      {children}
    </div>
  );
}

export interface LinkLineProps {
  editor: Editor;
  onClose: () => void;
}
/** Where one writes the address of a link. Empty, it takes the link away. */
export function LinkLine({ editor, onClose }: LinkLineProps) {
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
  return (
    <Line
      autoFocus
      inputMode="url"
      placeholder="https://"
      aria-label={say("Address of the link")}
      value={address}
      onChange={({ target }) => setAddress(target.value)}
      onEnter={set}
      onLeave={() => {
        onClose();
        editor.commands.focus();
      }}
    >
      <Button variant="ghost" onPress={set}>
        {say(address.trim() ? "Link" : "No link")}
      </Button>
    </Line>
  );
}
const linked = (href: string) => ({ type: "link", attrs: { href } });

/** What is on the picture that is chosen, for whoever can't see it. */
export function PictureLine({ editor, isNew }: { editor: Editor; isNew: boolean }) {
  const say = useSay();
  const { from } = editor.state.selection;
  const tell = (alt: string) =>
    editor.chain().updateAttributes("image", { alt }).setNodeSelection(from).run();
  const goOn = () => {
    editor.view.focus(); // at once, or the next letters are lost
    editor.commands.focus(editor.state.selection.to);
  };
  return (
    <Line
      autoFocus={isNew}
      placeholder={say("What is on the picture?")}
      aria-label={say("What is on the picture?")}
      value={editor.getAttributes("image")["alt"] ?? ""}
      onChange={({ target }) => tell(target.value)}
      onEnter={goOn}
      onLeave={goOn}
    />
  );
}
