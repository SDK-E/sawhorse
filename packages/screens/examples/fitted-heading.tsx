import { useLayoutEffect, useRef, useState } from "react";
import { fitJoined, fitWide, type WideLetters } from "./fitted-heading.fit.ts";
import type { JoinedLetters } from "./fitted-heading.joined.ts";

const css = `
.fitted{margin:0;font-weight:var(--s-regular);letter-spacing:-.032em;line-height:1.06;white-space:nowrap}
.fitted span{display:block}
[dir=rtl] .fitted{line-height:1.34;font-weight:500}`;

export interface FittedLetters {
  wide: WideLetters;
  /** For a script whose letters hold hands, such as Arabic. */
  joined?: JoinedLetters;
}

/**
 * A large heading whose every line fills the page exactly: the width of the letters changes, not only
 * their size. It needs a variable font and a table of how wide its letters are. Give it to the theme:
 * `display: fittedHeading({ wide })`.
 */
export const fittedHeading = ({ wide, joined }: FittedLetters) =>
  function FittedHeading({ children }: { children: string }) {
    const place = useRef<HTMLHeadingElement>(null);
    const [room, setRoom] = useState(346);
    useLayoutEffect(() => {
      const box = place.current?.parentElement;
      if (!box) return undefined;
      const watch = new ResizeObserver(() => setRoom(box.clientWidth));
      setRoom(box.clientWidth);
      watch.observe(box);
      return () => watch.disconnect();
    }, []);
    const limits = room < 580 ? { least: 34, most: 44 } : { least: 50, most: 84 };
    const hands = joined && fitJoined(children, room, limits, joined);
    const fit = hands ?? fitWide(children, room, limits, wide);
    // Letters nobody measured: large, and the line breaks where it wants.
    if (!fit)
      return (
        <h1 className="s-display" ref={place}>
          {children}
        </h1>
      );
    return (
      <h1
        className="fitted"
        ref={place}
        aria-label={children}
        style={{ fontSize: fit.size, fontFamily: hands ? joined?.family : wide.family }}
      >
        <style href="fitted" precedence="default">
          {css}
        </style>
        {fit.lines.map((line, at) => (
          <span
            key={at}
            aria-hidden
            style={hands ? {} : { fontVariationSettings: `'wdth' ${line.width.toFixed(1)}` }}
          >
            {`${line.words} `}
          </span>
        ))}
      </h1>
    );
  };
