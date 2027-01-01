import { useEffect, useId, useState, type ComponentType } from "react";
import { StatusText, type FieldKind } from "sawhorse/react";
import { draw, plain } from "./read.ts";
import { STYLE } from "./style.ts";
import type { WriterProps } from "./writer.tsx";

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
/** Formatted text that one writes as one sees it. Forms have it for every `formatted()` field; this is for a form of your own. */
export function Editor({ label, value, onChange, error }: EditorProps) {
  const id = useId();
  const [Writer, setWriter] = useState<ComponentType<WriterProps>>();
  useEffect(() => void import("./writer.tsx").then(({ Writer: it }) => setWriter(() => it)), []);
  const names = { labelledby: `${id}-label`, describedby: `${id}-below` };
  return (
    <div className="s-field" data-invalid={error ? true : undefined}>
      <Style />
      <span id={names.labelledby} className="react-aria-Label">
        {label}
      </span>
      <div className="s-box e-box">
        {Writer ? (
          <Writer {...{ value, onChange, names }} invalid={Boolean(error)} />
        ) : (
          <div className="e-text">
            <Words text={value} />
          </div>
        )}
      </div>
      <div id={names.describedby}>
        <StatusText status={error ? { text: error, urgent: true } : undefined} />
      </div>
    </div>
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
