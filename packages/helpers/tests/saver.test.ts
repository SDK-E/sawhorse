import { expect, test, vi } from "vitest";
import { createSaver } from "../src/react-forms.ts";

test("only the newest is saved, one after the other, and a refusal is tried again", async () => {
  vi.useFakeTimers();
  const states: string[] = [];
  const sent: string[] = [];
  let ends: ((error?: Error) => void)[] = [];
  const save = (value: string) => {
    sent.push(value);
    return new Promise<void>((done, fail) => ends.push((error) => (error ? fail(error) : done())));
  };
  const end = async (error?: Error) => {
    ends.shift()!(error);
    await vi.advanceTimersByTimeAsync(0);
  };
  const saver = createSaver("", (state) => states.push(state));
  saver.change("", save, 800);
  saver.change("a", save, 800);
  saver.change("ab", save, 800);
  await vi.advanceTimersByTimeAsync(799);
  expect(sent).toEqual([]);
  await vi.advanceTimersByTimeAsync(1);
  expect(sent).toEqual(["ab"]);
  // While it is on its way, two more: only the last of them goes, and after the first.
  saver.change("abc", save, 800);
  saver.change("abcd", save, 800);
  await vi.advanceTimersByTimeAsync(5000);
  expect(sent).toEqual(["ab"]);
  await end();
  expect(sent).toEqual(["ab", "abcd"]);
  await end(new Error("no network"));
  expect(states.at(-1)).toBe("failed");
  void saver.now();
  await vi.advanceTimersByTimeAsync(0);
  await end();
  expect(sent).toEqual(["ab", "abcd", "abcd"]);
  expect(states.at(-1)).toBe("saved");
  ends = [];
  vi.useRealTimers();
});
