import { expect, test } from "vitest";
import { plain } from "../src/index.ts";
import { draw, isOurs } from "../src/read.ts";

const box = (more = "") => `<input type="checkbox" disabled${more}>`;
const drawn = (text: string) => draw(text).replaceAll("\n", "");

test("headings begin below the title of the page, and the rest is what it says", () => {
  expect(drawn("# One\n\n### Two\n\nSome **bold**, *slanted*, ~~gone~~ and `<code>`.")).toBe(
    "<h2>One</h2><h3>Two</h3><p>Some <strong>bold</strong>, <em>slanted</em>, <s>gone</s> and <code>&lt;code&gt;</code>.</p>",
  );
  expect(drawn("3. three\n4. four")).toBe(`<ol start="3"><li>three</li><li>four</li></ol>`);
  expect(drawn("| a | b |\n|---|--:|\n| 1 | **2** |")).toContain(
    `<td style="text-align:right"><strong>2</strong></td>`,
  );
});

test("a to-do list has its boxes, with and without room between its lines", () => {
  expect(drawn("- [x] a **cup**\n- [ ] a friend\n- \\[ ] no box")).toBe(
    `<ul><li data-task="true">${box(" checked")}a <strong>cup</strong></li><li data-task="true">${box()}a friend</li><li>[ ] no box</li></ul>`,
  );
  expect(drawn("- [x] a\n\n- [X] b\n\nc [x] d")).toBe(
    `<ul><li data-task="true"><p>${box(" checked")}a</p></li><li data-task="true"><p>${box(" checked")}b</p></li></ul><p>c [x] d</p>`,
  );
});

test("whoever writes brings no code and no pictures from elsewhere into the page", () => {
  expect(drawn("Hi <b onclick=x()>you</b>\n\n<script>x()</script>")).toBe(
    "<p>Hi &lt;b onclick=x()&gt;you&lt;/b&gt;</p><p>&lt;script&gt;x()&lt;/script&gt;</p>",
  );
  const bad = ["javascript:x()", "JaVaScRiPt:x()", "jav&#x61;script:x()", "java&Tab;script:x()"];
  for (const one of [...bad, "data:text/html,x", "vbscript:x", "file:///etc", "blob:x"]) {
    const html = drawn(`[go](<${one}>) ![see](<${one}>) <${one}>`);
    expect(html, one).not.toContain("<img");
    for (const [, href] of html.matchAll(/href="([^"]*)"/g))
      // where a browser would go
      expect(new URL(href!, "https://here.example").origin, one).toBe("https://here.example");
  }
  expect(drawn("[go](https://x.example/?a=1&b)")).toBe(
    `<p><a href="https://x.example/?a=1&amp;b" rel="nofollow ugc noopener">go</a></p>`,
  );
  for (const one of ["https://else.example/c.png", "//else.example/c.png"])
    expect(drawn(`![a cat](<${one}>)`), one).toBe(`<p><span class="e-picture">a cat</span></p>`);
  expect(isOurs("/\\else.example/c.png")).toBe(false); // a browser reads it as //
  expect(drawn(`![a "cat" <x>](/api/files/1)`)).toBe(
    `<p><img src="/api/files/1?width=1280" alt="a &quot;cat&quot; &lt;x&gt;" loading="lazy"></p>`,
  );
});

test("an odd text takes no longer than others, or it would stop the server", () => {
  const odd = ["*a ", ">", "[a](", "`a``b", "- ", "<!--", "*a_b~~"];
  const from = performance.now();
  for (const one of odd) draw(one.repeat(50_000 / one.length));
  expect(performance.now() - from).toBeLessThan(3000);
});

test("the words alone make a preview", () => {
  const text =
    "# Our *garden*\n\nOpen **daily**  \nand late.\n\n- [x] a\n- b ![c](/d)\n\n| x | y |\n|---|---|\n| 1 | 2 |";
  expect(plain(text)).toBe("Our garden Open daily and late. a b c x y 1 2");
  expect(plain("One two three four", 12)).toBe("One two…");
  expect(plain("5 &lt; 6")).toBe("5 < 6");
});
