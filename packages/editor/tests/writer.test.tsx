import { JSDOM } from "jsdom";
import { act, StrictMode, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { expect, test, vi } from "vitest";

const { window: page } = new JSDOM("<main></main>", { pretendToBeVisual: true });
for (const name of ["document", "window", "Node", "HTMLElement", "MutationObserver", "DOMParser"])
  vi.stubGlobal(name, name === "window" ? page : page[name]);
for (const name of ["getComputedStyle", "requestAnimationFrame", "cancelAnimationFrame"])
  vi.stubGlobal(name, page[name].bind(page));
vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);

const { Writer } = await import("../src/writer.tsx");
const show = (value: string): ReactNode => (
  <StrictMode>
    <Writer
      {...{ value }}
      invalid={false}
      pictures
      names={{ labelledby: "a", describedby: "b" }}
      onChange={() => {}}
    />
  </StrictMode>
);

test("a form can be emptied, also in development, where React makes each editor twice", async () => {
  const main = page.document.querySelector("main")!;
  const root = createRoot(main);
  const shown = () => main.querySelector(".tiptap")?.textContent;
  await act(async () => root.render(show("Good **news**")));
  // The first editor says that it is ready a moment later, when it is gone already.
  await act(() => new Promise((done) => setTimeout(done, 50)));
  expect(shown()).toBe("Good news");
  await act(async () => root.render(show("")));
  expect(shown()).toBe("");
  await act(async () => root.unmount());
});
