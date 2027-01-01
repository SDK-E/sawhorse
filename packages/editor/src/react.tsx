import { useEffect, useId, useState, type ComponentType, type ReactNode } from "react";
import { StatusText, useSay, type FieldKind } from "sawhorse/react";
import { draw, plain } from "./read.ts";
import type { Standing } from "./line.ts";
import type { Someone } from "./merge.ts";
import { STYLE } from "./style.ts";

const Style = () => (
  <style href="sawhorse-editor" precedence="default">
    {STYLE}
  </style>
);

const Words = ({ text }: { text: string }) => (
  <div className="s-words" dangerouslySetInnerHTML={{ __html: draw(text) }} />
);

export interface FormattedProps {
  /** Markdown, from a `formatted()` field or from an agent. */
  text: string | null | undefined;
}
/** Shows Markdown formatted. Whoever wrote it can bring neither code nor pictures from elsewhere into the page. */
export const Formatted = ({ text }: FormattedProps) => (
  <>
    <Style />
    <Words text={text ?? ""} />
  </>
);

export interface EditorProps {
  label: string;
  /** Markdown. */
  value: string;
  onChange: (value: string) => void;
  error?: string | undefined;
}
interface FrameProps {
  label: string;
  error?: string | undefined;
  /** Beside the label. */
  more?: ReactNode;
  children: (names: { labelledby: string; describedby: string }) => ReactNode;
}
/** A field with its label, its frame, and what is wrong below it. */
function Frame({ label, error, more, children }: FrameProps) {
  const id = useId();
  const names = { labelledby: `${id}-label`, describedby: `${id}-below` };
  return (
    <div className="s-field" data-invalid={error ? true : undefined}>
      <Style />
      <div className="e-head">
        <span id={names.labelledby} className="react-aria-Label">
          {label}
        </span>
        {more}
      </div>
      <div className="s-box e-box">{children(names)}</div>
      <div id={names.describedby}>
        <StatusText status={error ? { text: error, urgent: true } : undefined} />
      </div>
    </div>
  );
}
/** The text as it is, until the editor is there. */
const Before = ({ text }: { text: string }) => (
  <div className="e-text">
    <Words {...{ text }} />
  </div>
);
/** A part that comes when it is shown, so that other pages stay small. */
function useLater<P>(load: () => Promise<ComponentType<P>>): ComponentType<P> | undefined {
  const [Part, setPart] = useState<ComponentType<P>>();
  useEffect(() => void load().then((it) => setPart(() => it)), []);
  return Part;
}

/** Formatted text that one writes as one sees it. Forms have it for every `formatted()` field; this is for a form of your own. */
export function Editor({ label, value, onChange, error }: EditorProps) {
  const Writer = useLater(() => import("./writer.tsx").then((it) => it.Writer));
  return (
    <Frame {...{ label, error }}>
      {(names) =>
        Writer ? (
          <Writer {...{ value, onChange, names }} invalid={Boolean(error)} />
        ) : (
          <Before text={value} />
        )
      }
    </Frame>
  );
}

export interface TogetherProps {
  /** The model. */
  of: { name: string; fields?: readonly { name: string; label: string }[] };
  record: { id: string };
  /** A field that is `formatted()`. */
  field: string;
  /** Left out: what the field is called. */
  label?: string;
}
/** One text that several people write in at the same moment. It saves by itself, and the record follows after a few seconds. For who may change the record. */
export function Together({ of: { name: of, fields = [] }, record, field, label }: TogetherProps) {
  const Shared = useLater(() => import("./together.tsx").then((it) => it.Shared));
  const [standing, onStanding] = useState<Standing>("opening");
  const [trouble, onTrouble] = useState<string>();
  const [others, onOthers] = useState<Someone[]>([]);
  const title = label ?? fields.find((one) => one.name === field)?.label ?? field;
  const before = <Before text={textOf((record as Record<string, unknown>)[field])} />;
  const place = { of, record: record.id, field };
  return (
    <Frame label={title} error={trouble} more={<Here {...{ others, standing }} />}>
      {(names) =>
        Shared ? (
          <Shared
            {...{ before, place, names, onStanding, onTrouble, onOthers }}
            invalid={Boolean(trouble)}
          />
        ) : (
          before
        )
      }
    </Frame>
  );
}
const SAYS: Record<Standing, string> = {
  opening: "Opening",
  saving: "Saving",
  saved: "Saved",
  lost: "No connection. What you write waits here",
};
/** Who else is here, and whether all is saved. */
function Here({ others, standing }: { others: readonly Someone[]; standing: Standing }) {
  const say = useSay();
  return (
    <span className="e-here">
      {others.map(({ id, name, color }) => (
        <span key={id} style={{ background: color }}>
          {name || say("Guest")}
        </span>
      ))}
      <span role="status">{say(SAYS[standing])}</span>
    </span>
  );
}

const textOf = (value: unknown): string => (typeof value === "string" ? value : "");
export const fields: Record<string, FieldKind> = {
  formatted: {
    form: ({ field: { label }, value, error, onChange }) => (
      <Editor {...{ label, error, onChange }} value={textOf(value)} />
    ),
    show: ({ value }) => plain(textOf(value), 120),
  },
};
