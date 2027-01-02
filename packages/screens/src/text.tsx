import type { ReactNode } from "react";
import { useTheme } from "./provider.tsx";

export interface HeadingProps {
  /** `display`: one large sentence that says what this page is about. */
  size?: "display" | "title" | "section";
  children: string;
}

/** The title of a page or section. */
export function Heading({ size = "title", children }: HeadingProps) {
  const { display: Display } = useTheme().theme;
  if (size === "section") return <h2 className="s-section-title">{children}</h2>;
  if (size === "display" && Display) return <Display>{children}</Display>;
  return <h1 className={`s-${size}`}>{children}</h1>;
}

export interface TextProps {
  size?: "small" | "text" | "large";
  strong?: boolean;
  muted?: boolean;
  /** Only screen readers say it, where the eye sees it from what stands around. */
  unseen?: boolean;
  children: ReactNode;
}

/** Words. */
export const Text = ({ size = "text", strong, muted, unseen, children }: TextProps) =>
  unseen ? (
    <span className="s-unseen">{children}</span>
  ) : (
    <p className={`s-${size}`} data-strong={strong} data-muted={muted}>
      {children}
    </p>
  );
