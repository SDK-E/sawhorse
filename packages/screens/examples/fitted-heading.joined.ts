/** Letters that change with their neighbours. A line of them fills its room by longer strokes. */
export interface JoinedLetters {
  family: string;
  /** By the letter and its place: 0 alone, 1 first, 2 middle, 3 last. In thousandths of its size. */
  table: Readonly<Record<string, readonly [number, number, number, number]>>;
  /** How long one more stroke is. */
  stroke: number;
}

const STROKE = "ـ";
/** They hold only the hand of the one before them. */
const LAST_ONLY = new Set("اأإآٱدذرزوؤةىء");
const MOST_STROKES = 5;

const isLetter = (letter: string | undefined): boolean =>
  letter !== undefined && /\p{Script=Arabic}/u.test(letter) && /\p{L}/u.test(letter);
/** Does this letter reach out to the next one? */
const reaches = (letter: string | undefined): boolean =>
  letter !== undefined && isLetter(letter) && letter.length === 1 && !LAST_ONLY.has(letter);

/** How long words are at a size of 1. Nothing when a letter was never measured. */
export function lengthJoined(words: string, { table }: JoinedLetters): number | undefined {
  // Lam and alef are drawn as one letter.
  const letters = words.replace(/\p{M}/gu, "").match(/ل[اأإآ]|./gsu) ?? [];
  let sum = 0;
  for (const [at, letter] of letters.entries()) {
    const forms = table[letter];
    if (!forms) return undefined;
    const before = isLetter(letter) && letter !== "ء" && reaches(letters[at - 1]);
    const after = reaches(letter) && isLetter(letters[at + 1]) && letters[at + 1] !== "ء";
    sum += forms[before ? (after ? 2 : 3) : after ? 1 : 0];
  }
  return sum / 1000;
}

/** Where a word may be drawn longer: between two letters that hold hands, the last such place first. */
function placeOf(word: string): number | undefined {
  for (let at = word.length - 1; at > 0; at--) {
    // Lam and alef are one letter together.
    const lamAlef = word[at - 1] === "ل" && "اأإآ".includes(word[at] as string);
    if (reaches(word[at - 1]) && isLetter(word[at]) && word[at] !== "ء" && !lamAlef) return at;
  }
  return undefined;
}

/** Makes a line as long as its room, by strokes shared out among its words. */
export function fillJoined(words: string, missing: number, { stroke }: JoinedLetters): string {
  const all = words.split(" ");
  const places = all.map(placeOf);
  const many = Math.floor((missing * 1000) / stroke);
  const count = places.filter((place) => place !== undefined).length;
  if (many < 1 || count === 0 || many > count * MOST_STROKES) return words;
  let left = many;
  let open = count;
  return all
    .map((word, at) => {
      const place = places[at];
      if (place === undefined) return word;
      const mine = Math.ceil(left / open);
      left -= mine;
      open -= 1;
      return word.slice(0, place) + STROKE.repeat(mine) + word.slice(place);
    })
    .join(" ");
}
