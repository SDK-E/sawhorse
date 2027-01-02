import { useEditorState, type Editor } from "@tiptap/react";
import { Bold, Code, Heading2, Heading3, ImagePlus, Italic, Link, List } from "lucide-react";
import { ListChecks, ListOrdered, Redo2, TextQuote, Undo2, type LucideIcon } from "lucide-react";
import { Fragment, useRef, type KeyboardEvent } from "react";
import { useSay } from "sawhorse/react";

type Chain = ReturnType<Editor["chain"]>;
interface Tool {
  sign: LucideIcon;
  /** Left out: it opens the line for a link, or the pictures of this device. */
  press?: (chain: Chain) => Chain;
  /** It is on where the text is this. */
  is?: [name: string, how?: object];
}
const GROUPS: readonly Record<string, Tool>[] = [
  {
    Bold: { sign: Bold, press: (go) => go.toggleBold(), is: ["bold"] },
    Italic: { sign: Italic, press: (go) => go.toggleItalic(), is: ["italic"] },
    Link: { sign: Link, is: ["link"] },
    Picture: { sign: ImagePlus, is: ["image"] },
  },
  {
    Heading: {
      sign: Heading2,
      press: (go) => go.toggleHeading({ level: 2 }),
      is: ["heading", { level: 2 }],
    },
    "Small heading": {
      sign: Heading3,
      press: (go) => go.toggleHeading({ level: 3 }),
      is: ["heading", { level: 3 }],
    },
  },
  {
    List: { sign: List, press: (go) => go.toggleBulletList(), is: ["bulletList"] },
    "Numbered list": {
      sign: ListOrdered,
      press: (go) => go.toggleOrderedList(),
      is: ["orderedList"],
    },
    "To-do list": { sign: ListChecks, press: (go) => go.toggleTaskList(), is: ["taskList"] },
    Quote: { sign: TextQuote, press: (go) => go.toggleBlockquote(), is: ["blockquote"] },
    Code: { sign: Code, press: (go) => go.toggleCodeBlock(), is: ["codeBlock"] },
  },
  {
    Undo: { sign: Undo2, press: (go) => go.undo() },
    Redo: { sign: Redo2, press: (go) => go.redo() },
  },
];
const TOOLS = GROUPS.flatMap((group) => Object.entries(group));

/** One stop for the Tab key, and the arrows go from one to the next. */
function walk(event: KeyboardEvent<HTMLElement>): void {
  const all = [...event.currentTarget.querySelectorAll("button")];
  const at = all.indexOf(event.target as HTMLButtonElement);
  const [back, on] = ["ArrowLeft", "ArrowRight"];
  const step = getComputedStyle(event.currentTarget).direction === "rtl" ? -1 : 1;
  const to = { [back!]: at - step, [on!]: at + step, Home: 0, End: -1 }[event.key];
  if (at < 0 || to === undefined) return;
  event.preventDefault();
  for (const one of all) one.tabIndex = -1;
  const next = all.at(to % all.length)!;
  next.tabIndex = 0;
  next.focus();
}

interface ToolsProps {
  editor: Editor;
  onLink: () => void;
  /** Left out: this text takes no pictures. */
  send?: (files: File[]) => void;
}
export function Tools({ editor, onLink, send }: ToolsProps) {
  const say = useSay();
  const input = useRef<HTMLInputElement>(null);
  // Emptied first, or the browser says nothing when the same picture is chosen again.
  const choose = () => Object.assign(input.current!, { value: "" }).click();
  const on = useEditorState({
    editor,
    selector: () =>
      Object.fromEntries(TOOLS.map(([name, { is }]) => [name, is && editor.isActive(...is)])),
  });
  const draw = ([name, { sign: Sign, press }]: [string, Tool]) => (
    <button
      key={name}
      type="button"
      title={say(name)}
      aria-label={say(name)}
      aria-pressed={on[name]}
      tabIndex={name === TOOLS[0]![0] ? 0 : -1}
      onMouseDown={(event) => event.preventDefault()} // what is marked in the text stays marked
      onClick={() => {
        if (press) press(editor.chain().focus()).run();
        else if (name === "Link") onLink();
        else choose();
      }}
    >
      <Sign aria-hidden />
    </button>
  );
  return (
    <div role="toolbar" aria-label={say("Formatting")} onKeyDown={walk}>
      {GROUPS.map((group, at) => (
        <Fragment key={at}>
          {at > 0 && <i />}
          {Object.entries(group)
            .filter(([name]) => send || name !== "Picture")
            .map(draw)}
        </Fragment>
      ))}
      <input
        {...{ ref: input, type: "file", accept: "image/*", multiple: true, hidden: true }}
        aria-label={say("Picture")}
        onChange={({ target }) => send?.([...target.files!])}
      />
    </div>
  );
}
