import { renderToStaticMarkup as draw } from "react-dom/server";
import { expect, test } from "vitest";
import { AgentActivity, ThemeProvider } from "../src/index.ts";
import { Reader } from "../src/reader.tsx";

const activity = (given: { text: string; loading?: boolean }) =>
  draw(
    <ThemeProvider>
      <AgentActivity who="Helper" {...given} />
    </ThemeProvider>,
  );
const read = (text: string) => draw(<Reader text={text} />);

test("what a model wrote is shown as it is meant", () => {
  const drawn = read("# Week\n\n- **Rest**\n- [Shop](/shop)\n\n| a | b |\n|---|---|\n| 1 | 2 |");
  expect(drawn).toContain("<h3>Week</h3><ul><li><strong>Rest</strong></li>");
  expect(drawn).toMatch(/<a href="\/shop"[^>]*>Shop<\/a>/);
  expect(drawn).toContain("<table>");
  expect(read("snake_case, 2 * 3 * 4")).toContain("<p>snake_case, 2 * 3 * 4</p>");
});

test("it brings no code, and no picture that tells its owner who reads here", () => {
  const bad = read(
    "[a](javascript:alert(1)) [b](JaVaScRiPt&#58;alert(1)) [c](data:text/html,x) <img src=x onerror=alert(1)> <script>x</script> ![words](https://elsewhere.example/?q=secret) ![x](//elsewhere.example/b)\n\n[d][1]\n\n[1]: javascript:alert(1)",
  );
  expect(bad).not.toMatch(/href=|<img|<script|elsewhere/);
  expect(bad).toContain("words");
  expect(read("![A map](/api/files/0198-ab)")).toContain(
    '<img src="/api/files/0198-ab" alt="A map"',
  );
});

test("until the reader is there, and while it only works, the text stands as it is", () => {
  expect(activity({ text: "**Hi**" })).toContain(">**Hi**</div>");
  expect(activity({ text: "Looks", loading: true })).toContain("<span>Looks</span>");
});
