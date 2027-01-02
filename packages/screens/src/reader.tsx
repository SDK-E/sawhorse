import Markdown from "markdown-to-jsx/react";
import type { ComponentProps } from "react";

/** A picture from elsewhere would tell its owner what was asked here, so only its words are shown. */
const Picture = ({ src = "", alt = "" }: ComponentProps<"img">) =>
  /^\/api\/files\/[\w-]+$/.test(src) ? <img {...{ src, alt }} loading="lazy" /> : alt;
/** Without an id: a page may have one of that name. */
const Heading = ({ children }: ComponentProps<"h3">) => <h3>{children}</h3>;
const headings = ["h1", "h2", "h3", "h4", "h5", "h6"].map((name) => [name, Heading]);
const overrides = { img: Picture, ...Object.fromEntries(headings) };
const options = { disableParsingRawHTML: true, forceBlock: true, forceWrapper: true, overrides };

/** Shows Markdown that a model wrote. It loads only once an answer has some. */
export const Reader = ({ text }: { text: string }) => (
  <Markdown options={options} className="s-answer">
    {text}
  </Markdown>
);
