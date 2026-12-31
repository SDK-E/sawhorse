import { roomOf } from "./theme.ts";
import type { ReactNode } from "react";
import { Act, Button, type Action } from "./button.tsx";

/**
 * One sentence, with `urgent` or `loading`.
 *
 * Nearly every part takes it as `status`, as words alone or as this.
 */
export interface Status {
  text: string;
  /** Look at this first. */
  urgent?: boolean;
  /** Something is being done. */
  loading?: boolean;
  action?: Action;
}

/** Words at work: they breathe. */
export const Working = ({ children }: { children: ReactNode }) => (
  <span className="s-working" data-text={typeof children === "string" ? children : undefined}>
    <span>{children}</span>
  </span>
);

/** How a thing stands, read out when it changes. */
export function StatusText({ status, id }: { status: string | Status | undefined; id?: string }) {
  const { text, urgent, loading, action }: Status =
    typeof status === "object" ? status : { text: status ?? "" };
  return (
    <div className="s-status" id={id} aria-live="polite">
      {text && (
        <p data-urgent={urgent}>
          {loading ? <Working>{text}</Working> : text} {action && <Act {...action} />}
        </p>
      )}
    </div>
  );
}

export interface EmptyStateProps {
  title: string;
  description?: string;
  action?: Action;
  /** It is on its way: shapes at once, and the words when it takes longer. */
  loading?: boolean;
}

/** Nothing yet, still loading, or refused. */
export function EmptyState({ title, description, action, loading = false }: EmptyStateProps) {
  return (
    <div
      className="s-empty s-column"
      style={roomOf("sm")}
      data-loading={loading || undefined}
      role="status"
    >
      {loading && [86, 64, 73, 52].map((wide) => <i key={wide} style={{ width: `${wide}%` }} />)}
      <p className="s-large">{loading ? <Working>{title}</Working> : title}</p>
      {description && <p className="s-muted">{description}</p>}
      {action && <Button {...action}>{action.label}</Button>}
    </div>
  );
}

export interface BannerProps {
  text: string;
  action?: Action;
}

/** What is true for the whole page: no network. */
export function Banner({ text, action }: BannerProps) {
  return (
    <div className="s-banner s-between" role="status">
      <span>{text}</span>
      {action && <Act {...action} />}
    </div>
  );
}
