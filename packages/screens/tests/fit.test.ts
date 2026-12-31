import { describe, expect, test } from "vitest";
import {
  fitJoined,
  fitWide,
  lengthOf,
  type WideFit,
  type WideLetters,
} from "../examples/fitted-heading.fit.ts";
import { fillJoined, lengthJoined, type JoinedLetters } from "../examples/fitted-heading.joined.ts";

const letters: WideLetters = {
  family: "Wide",
  at: [78, 100, 132],
  table: { n: [500, 560, 640], i: [200, 220, 250], " ": [173, 218, 248] },
};
const fits = (text: string): WideFit => fitWide(text, 346, phone, letters) as WideFit;
const phone = { least: 34, most: 44 };

describe("the wide line", () => {
  test.each(["nnnnn nnnn nnnn nn nnnnn nnnnnn", "nininin nnnnnnnn", "nnn nnn nnn nnn nnn nnn nnn"])(
    "fills its room and never leaves it: %s",
    (text) => {
      const { size, lines } = fits(text);
      expect(lines.map((line) => line.words).join(" ")).toBe(text);
      const lengths = lines.map((line) => lengthOf(line.words, line.width, letters) * size);
      expect(Math.max(...lengths)).toBeLessThanOrEqual(346.01);
      expect(Math.max(...lengths)).toBeGreaterThan(346 * 0.96);
    },
  );

  test("a word longer than the room gets smaller letters, and stays whole", () => {
    const { size, lines } = fits("n".repeat(40));
    expect(lines).toHaveLength(1);
    expect(size).toBeLessThan(phone.least);
  });

  test("one short word doesn't shout", () => {
    expect(fits("nn").lines[0]?.width).toBeLessThanOrEqual(114);
  });

  test("another script than the measured one is left to the page", () => {
    expect(fitWide("Добрый день", 346, phone, letters)).toBeUndefined();
  });
});

const four = [500, 400, 300, 450] as const;
const arabic: JoinedLetters = {
  family: "Joined",
  stroke: 100,
  table: Object.fromEntries([..."ابتسكعمفةدرن ", "لا"].map((letter) => [letter, four])),
};

test("joined letters fill their room with longer strokes, never between two that don't touch", () => {
  const words = "كتب سمك";
  const longer = fillJoined(words, 0.4, arabic);
  expect(longer.replaceAll("ـ", "")).toBe(words);
  expect(longer.length - words.length).toBe(4);
  expect(lengthJoined(words, arabic)).toBeGreaterThan(2);
  expect(fillJoined("دار", 0.4, arabic)).toBe("دار");
  expect(fitJoined(words, 300, phone, arabic)?.lines).toHaveLength(1);
  expect(fitJoined("سلام Kiln", 300, phone, arabic)).toBeUndefined();
});
