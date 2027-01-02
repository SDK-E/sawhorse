import MarkdownIt from "markdown-it";

/** Where a link may lead: to the web, to a mail, to a phone, or to a place here. Everything else, `javascript:` above all, is no link. */
export const isSafe = (href: string): boolean =>
  ["https:", "http:", "mailto:", "tel:"].includes(
    URL.parse(href, "https://here.example")?.protocol ?? "",
  );

/** A picture from elsewhere would tell its owner who reads this. Only those of the project itself are shown. */
export const isOurs = (src: string): boolean => /^\/(?![/\\])/.test(src);

/** One that was sent here comes as small as a page needs it. */
export const sized = (src: string): string =>
  /^\/api\/files\/[\w-]+$/.test(src) ? `${src}?width=1280` : src;

/** The files that a text shows, by their address. */
export const filesIn = (text: string): string[] =>
  [...text.matchAll(/\/api\/files\/([\w-]+)/g)].map(([, id]) => id!);

/** HTML in a text is shown as the letters it is. However odd a text is, reading it takes no longer than its length. */
const reader = new MarkdownIt({ html: false });
reader.validateLink = isSafe;

type Token = ReturnType<typeof reader.parse>[number];

/** A point of a list that begins with `[ ]` or `[x]` gets a box. */
const TASK = /^\[([ x])\]\s+/i;
reader.core.ruler.push("boxes", ({ tokens, Token: Made }) => {
  for (const [at, point] of tokens.entries()) {
    const { content = "", children } = tokens[at + 2] ?? {};
    const task = point.type === "list_item_open" && TASK.exec(content);
    if (!task || !children?.[0]) continue;
    const box = new Made("html_inline", "", 0);
    box.content = `<input type="checkbox" disabled${task[1] === " " ? "" : " checked"}>`;
    children[0].content = children[0].content.replace(TASK, "");
    children.unshift(box);
    point.attrSet("data-task", "true");
  }
});

const rules = reader.renderer.rules;
/** The title of a page is its one heading of the first level, so what people write begins below it. */
rules["heading_open"] = (tokens, at) => `<h${level(tokens[at]!)}>`;
rules["heading_close"] = (tokens, at) => `</h${level(tokens[at]!)}>\n`;
const level = ({ tag }: Token): number => Math.max(2, Number(tag.slice(1)));
rules["link_open"] = (tokens, at, options, _, self) => {
  tokens[at]!.attrSet("rel", "nofollow ugc noopener");
  return self.renderToken(tokens, at, options);
};
rules["image"] = (tokens, at) => {
  const { content, attrGet } = tokens[at]!;
  const src = String(attrGet.call(tokens[at], "src"));
  const words = reader.utils.escapeHtml(content || (isOurs(src) ? "" : src));
  return isOurs(src)
    ? `<img src="${reader.utils.escapeHtml(sized(src))}" alt="${words}" loading="lazy">`
    : `<span class="e-picture">${words}</span>`;
};

/** Markdown as HTML that is safe to show, whoever wrote it. */
export const draw = (markdown: string): string => reader.render(markdown);

const wordsIn = ({ type, content, children }: Token): string => {
  if (type === "html_inline") return ""; // a box
  if (type.endsWith("break")) return " ";
  return type === "inline" ? children!.map(wordsIn).join("") : content;
};

/** Only the words, in one line: for a preview, a mail or a search engine. Longer than `max` letters, it ends with "…". */
export function plain(markdown: string, max = Infinity): string {
  const words = reader.parse(markdown, {}).map(wordsIn).join(" ").replace(/\s+/g, " ").trim();
  if (words.length <= max) return words;
  return `${words.slice(0, max - 1).replace(/\s+\S*$/, "")}…`;
}
