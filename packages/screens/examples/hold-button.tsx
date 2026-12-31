import { useEffect, useRef, useState } from "react";
import { Button } from "react-aria-components";

const TIME = 900;
const css = `
.hold{position:relative;overflow:clip;isolation:isolate;touch-action:none;user-select:none}
.hold>i{position:absolute;inset:0;z-index:-1;background:color-mix(in srgb,var(--s-background) 34%,var(--s-accent));transform:scaleX(0);transform-origin:0 0;transition:transform .18s}
.hold[data-held]>i{transform:scaleX(1);transition:transform ${TIME}ms linear}`;

export interface HoldButtonProps {
  children: string;
  /** Held long enough. */
  onHeld: () => void;
  /** Pressed by keys or by a screen reader, which can't hold: ask in words instead. */
  onAsk: () => void;
}

/** A button one keeps pressed, for what must not happen by a slip of the finger. */
export function HoldButton({ children, onHeld, onAsk }: HoldButtonProps) {
  const [down, setDown] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  return (
    <Button
      className="s-button s-primary hold"
      data-held={down || undefined}
      onPressStart={({ pointerType }) => {
        if (pointerType === "keyboard" || pointerType === "virtual") return onAsk();
        setDown(true);
        timer.current = setTimeout(onHeld, TIME);
      }}
      onPressEnd={() => {
        clearTimeout(timer.current);
        setDown(false);
      }}
    >
      <style href="hold" precedence="default">
        {css}
      </style>
      <i aria-hidden />
      {children}
    </Button>
  );
}
