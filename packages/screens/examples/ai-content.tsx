import { Button, StatusText, type Action, type Status } from "@sdk-e/sawhorse-screens";
import type { ReactNode } from "react";
import { InfoPopover } from "./info-popover.tsx";

const css = `.from-ai>small::before{content:"";display:inline-block;width:3px;height:1.05em;margin-inline-end:.55em;background:currentColor;vertical-align:-.16em}`;

export interface AiContentProps {
  /** "Written by an AI from two mails." */
  text: string;
  sources?: readonly Action[];
  reason?: string;
  /** What it isn't sure of. */
  unsure?: string | Status;
  children: ReactNode;
}

/** Something an AI made: it says so under it, from what, and what is only a guess. */
export const AiContent = ({ text, sources = [], reason, unsure, children }: AiContentProps) => (
  <div className="from-ai">
    <style href="from-ai" precedence="default">
      {css}
    </style>
    {children}
    <small>
      {text}{" "}
      {sources.map((source) => (
        <Button key={source.label} variant="ghost" {...source}>
          {source.label}
        </Button>
      ))}
    </small>
    {reason && <InfoPopover>{reason}</InfoPopover>}
    <StatusText status={typeof unsure === "string" ? { text: unsure, urgent: true } : unsure} />
  </div>
);
