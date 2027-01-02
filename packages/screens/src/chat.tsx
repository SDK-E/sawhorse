import type { KeyboardEvent, ReactNode } from "react";
import { Answer } from "./answer.tsx";
import { Act, Button, type Action } from "./button.tsx";
import { useTheme } from "./provider.tsx";
import { roomOf } from "./theme.ts";
import { StatusText, Working, type Status } from "./status.tsx";

export interface ChatMessageProps {
  who: string;
  text: string;
  when?: string;
  fromMe?: boolean;
  /** Before it: a picture of who wrote. */
  leading?: ReactNode;
  status?: string | Status;
  /** Under the words: a card, a picture. */
  children?: ReactNode;
}

/** What somebody said. */
export function ChatMessage(props: ChatMessageProps) {
  const { who, text, when, fromMe, leading, status, children } = props;
  return (
    <article className="s-message" data-mine={fromMe}>
      {leading}
      <div>
        <small>
          <b>{who}</b> {when}
        </small>
        <p>{text}</p>
        {children}
        <StatusText status={status} />
      </div>
    </article>
  );
}

export interface ChatInputProps {
  /** Stands in it while it is empty. */
  label?: string;
  value: string;
  onChange: (value: string) => void;
  onSend: () => void;
  /** Beside the button: add a file. */
  actions?: readonly Action[] | undefined;
  /** Beside the button as well. */
  children?: ReactNode;
  status?: string | Status | undefined;
}

/** On a phone, Enter begins a new line: there the button sends. */
const isTouch = (): boolean => matchMedia("(pointer: coarse)").matches;

/** Where one writes. Enter sends. */
export function ChatInput({ label, value, onChange, onSend, ...more }: ChatInputProps) {
  const { actions, children, status } = more;
  const { strings } = useTheme();
  const name = label ?? strings.writeMessage;
  const empty = value.trim() === "";
  const onKeyDown = (event: KeyboardEvent): void => {
    if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
    if (isTouch()) return;
    event.preventDefault();
    if (!empty) onSend();
  };
  return (
    <form
      className="s-chat-input"
      onSubmit={(event) => {
        event.preventDefault();
        if (!empty) onSend();
      }}
    >
      <div className="s-box s-column" style={roomOf("sm")}>
        <textarea
          rows={1}
          aria-label={name}
          placeholder={name}
          value={value}
          onKeyDown={onKeyDown}
          onChange={(event) => onChange(event.target.value)}
        />
        <div className="s-row" style={roomOf("sm")} data-empty={empty || undefined}>
          {actions?.map((action) => (
            <Act key={action.label} {...action} />
          ))}
          {children}
          <Button type="submit">{strings.send}</Button>
        </div>
      </div>
      <StatusText status={status} />
    </form>
  );
}

export interface AgentActivityProps {
  who: string;
  /** What it says, as text or Markdown, or what it does right now. */
  text: string;
  loading?: boolean;
  /** Stops it. */
  stop?: Action;
  /** What it did until here, in plain words. */
  steps?: readonly { text: string; status: "done" | "now" | "failed" }[];
  /** What it asks, with its buttons. */
  children?: ReactNode;
}

const signs = { done: "✓", now: "•", failed: "!" };

/** What an AI does and says. */
export function AgentActivity(props: AgentActivityProps) {
  const { who, text, loading, stop, steps = [], children } = props;
  const { strings } = useTheme();
  return (
    <section className="s-agent" aria-label={who}>
      <header className="s-between">
        <b>{who}</b>
        {stop && <Act {...stop} />}
      </header>
      <div className="s-large" role="status">
        {loading ? <Working>{text}</Working> : <Answer text={text} />}
      </div>
      {steps.length > 0 && (
        <details>
          <summary>{strings.allSteps}</summary>
          <ol className="s-steps">
            {steps.map((step, at) => (
              <li key={at}>
                {signs[step.status]} {step.text}
              </li>
            ))}
          </ol>
        </details>
      )}
      {children}
    </section>
  );
}
