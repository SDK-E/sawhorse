/** How many letters have to change until one word is the other. */
function between(one: string, other: string): number {
  let row = Array.from({ length: other.length + 1 }, (_, i) => i);
  for (const [i, letter] of [...one].entries()) {
    const next = [i + 1];
    for (const [j, there] of [...other].entries())
      next.push(Math.min(next[j]! + 1, row[j + 1]! + 1, row[j]! + (letter === there ? 0 : 1)));
    row = next;
  }
  return row.at(-1)!;
}

/** ` Do you mean list?`, or nothing where no name is close. */
export function meant(word: string, names: readonly string[]): string {
  const [best] = names
    .map((name) => ({ name, far: name.includes(word) ? 1 : between(word, name) }))
    .toSorted((a, b) => a.far - b.far);
  return best && best.far <= Math.max(1, word.length / 3) ? ` Do you mean ${best.name}?` : "";
}
