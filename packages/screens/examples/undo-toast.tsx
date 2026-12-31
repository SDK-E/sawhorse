import { Button } from "@sdk-e/sawhorse-screens";
import { useEffect, useRef, useState } from "react";

const css = `
.undo{position:fixed;z-index:15;inset:auto 16px 74px;margin:auto;width:fit-content;display:flex;gap:22px;align-items:center;padding:16px 26px;border-radius:28px;background:var(--s-background);box-shadow:inset 0 0 0 1.5px var(--s-text-color),0 10px 30px #0000001a;animation:undo .28s cubic-bezier(.2,.9,.25,1)}
@keyframes undo{from{transform:translateY(90px)}}`;

export interface UndoToastProps {
  text: string;
  label?: string;
  onUndo: () => void;
  onDismiss: () => void;
  seconds?: number;
}

/** What was just done, and the way back. The seconds only pass while no hand and no key is on it. */
export function UndoToast(props: UndoToastProps) {
  const { text, label = "Undo", onUndo, onDismiss, seconds = 10 } = props;
  const gone = useRef(onDismiss);
  gone.current = onDismiss;
  const [held, setHeld] = useState(false);
  useEffect(() => {
    if (held) return undefined;
    const timer = setTimeout(() => gone.current(), seconds * 1000);
    return () => clearTimeout(timer);
  }, [seconds, text, held]);
  return (
    <div
      className="undo"
      role="status"
      onPointerEnter={() => setHeld(true)}
      onPointerLeave={() => setHeld(false)}
      onFocus={() => setHeld(true)}
      onBlur={() => setHeld(false)}
    >
      <style href="undo" precedence="default">
        {css}
      </style>
      <span>{text}</span>
      <Button variant="ghost" onPress={onUndo}>
        {label}
      </Button>
    </div>
  );
}
