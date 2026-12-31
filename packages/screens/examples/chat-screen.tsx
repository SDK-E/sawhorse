import { Button, ChatMessage, type Action } from "@sdk-e/sawhorse-screens";
import { useEffect, useRef, type ComponentProps, type ReactNode } from "react";

const css = `
.talk{display:flex;flex-direction:column;height:calc(100dvh - 60px);padding:0 var(--s-margin)}
.talk>header{margin:0 calc(-1*var(--s-margin));padding:20px var(--s-margin) 8px;font-size:var(--s-large);font-weight:var(--s-strong)}
.talk>[role=log]{flex:1;min-height:0;overflow:hidden auto;overscroll-behavior:contain;display:flex;flex-direction:column-reverse;gap:18px;padding:16px 0}
.talk>[role=log]>*{flex:none;max-width:760px}
.talk>[role=log]>.s-ghost{align-self:center}
.talk>[role=log] h2{padding:18px 0 4px;text-align:center;font-size:var(--s-small);color:var(--s-muted)}
.talk>:last-child{padding:10px 0 14px}`;

export interface ChatScreenProps {
  label: string;
  header?: ReactNode;
  /** The oldest first. `day` stands above the first message of a day. */
  messages: readonly (ComponentProps<typeof ChatMessage> & { id: string; day?: string })[];
  /** "Nadia writes" */
  typing?: string;
  /** Older ones. */
  more?: Action;
  /** A `ChatInput`. */
  children: ReactNode;
}

/** A talk between people that fills the page: the newest message below, the past above it. */
export function ChatScreen(props: ChatScreenProps) {
  const { label, header, messages, typing, more, children } = props;
  const past = useRef<HTMLDivElement>(null);
  const newest = messages.at(-1)?.id;
  // The list is laid from the bottom, so its start is the newest message.
  useEffect(() => {
    void past.current?.scrollTo({ top: 0, behavior: "smooth" });
  }, [newest]);
  return (
    <main className="talk" aria-label={label}>
      <style href="talk" precedence="default">
        {css}
      </style>
      {header && <header>{header}</header>}
      <div role="log" ref={past}>
        {typing && <small>{typing}</small>}
        {messages.toReversed().map(({ id, day, ...message }) => (
          <div key={id}>
            {day && <h2>{day}</h2>}
            <ChatMessage {...message} />
          </div>
        ))}
        {more && (
          <Button variant="ghost" {...more}>
            {more.label}
          </Button>
        )}
      </div>
      <div>{children}</div>
    </main>
  );
}
