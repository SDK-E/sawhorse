import { useState, type ReactNode } from "react";

const css = `
.roll{display:inline-grid;overflow:hidden;vertical-align:bottom}
.roll>*{grid-area:1/1;animation:roll-in .46s cubic-bezier(.2,.9,.25,1)}
.roll>[aria-hidden]{animation:roll-out .46s cubic-bezier(.2,.9,.25,1) forwards}
@keyframes roll-in{from{transform:translateY(100%)}}
@keyframes roll-out{to{transform:translateY(-100%);visibility:hidden}}
.arrive{animation:arrive .46s cubic-bezier(.2,.9,.25,1)}
@keyframes arrive{from{opacity:0;transform:translateY(14px)}}`;
const Css = () => (
  <style href="transition" precedence="default">
    {css}
  </style>
);

/** What this was before it became what it is. */
function useWas<T>(value: T): T | undefined {
  const [pair, setPair] = useState<{ now: T; was?: T }>({ now: value });
  if (pair.now !== value) setPair({ now: value, was: pair.now });
  return pair.was;
}

/** A sum or a count goes to its new value: the old one leaves above, the new one comes from below. */
export function RollingValue({ children }: { children: string }) {
  const was = useWas(children);
  if (was === undefined) return children;
  return (
    <span className="roll">
      <Css />
      <span key={children}>{children}</span>
      <span key={`${children}-was`} aria-hidden>
        {was}
      </span>
    </span>
  );
}

/** When `of` changes, what stands here arrives anew: the next page, the next day. */
export function Transition({ of, children }: { of: string; children: ReactNode }) {
  const was = useWas(of);
  return (
    <div key={of} className={was === undefined ? undefined : "arrive"}>
      <Css />
      {children}
    </div>
  );
}
