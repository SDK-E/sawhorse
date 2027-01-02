import { useEffect, useState } from "react";

/** Signs of Markdown. A text without them is shown as it is, and the page never loads what reads them. */
const SIGNS = /[*_`[|]|^ *(?:#{1,6}|>|[-+]|\d+[.)]) /m;

/** What a model wrote: its lists, bold words and tables as such. */
export function Answer({ text }: { text: string }) {
  const [Reader, setReader] = useState<(typeof import("./reader.tsx"))["Reader"]>();
  const isSigned = SIGNS.test(text);
  useEffect(() => {
    if (isSigned) import("./reader.tsx").then((it) => setReader(() => it.Reader)).catch(() => {});
  }, [isSigned]);
  return isSigned && Reader ? <Reader text={text} /> : text;
}
