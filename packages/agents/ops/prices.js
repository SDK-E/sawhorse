// Writes src/prices.json anew, from the open list at models.dev: node ops/prices.js
// Each model: dollars for a million tokens read, written, read again and kept, then how many it can read at once, and what it sees besides words when that isn't "image pdf".
import { writeFileSync } from "node:fs";
import { plainOf } from "../src/money.ts";

const list = await (await fetch("https://models.dev/api.json")).json();
const RESELLERS = ["deepinfra", "togetherai"];
const rows = {};
const SINCE = `${new Date().getFullYear() - 1}-01-01`;
const sees = ({ input }) => {
  const kinds = input.filter((kind) => kind !== "text").join(" ");
  return kinds === "image pdf" ? [] : [kinds];
};
for (const [maker, { npm, models }] of Object.entries(list)) {
  if (npm !== `@ai-sdk/${maker}` && !["deepseek", "alibaba"].includes(maker)) continue;
  if (RESELLERS.includes(maker)) continue;
  const short = { "amazon-bedrock": "bedrock", "google-vertex": "vertex" }[maker] ?? maker;
  for (const [name, { cost, limit, modalities, ...one }] of Object.entries(models)) {
    // All of it goes into each project that is built: only what somebody would choose today.
    if (!cost || !modalities.output.includes("text") || one.release_date < SINCE) continue;
    const { input, output, cache_read: again = input, cache_write: kept = input } = cost;
    rows[`${short}/${name}`] = [input, output, again, kept, limit.context, ...sees(modalities)];
  }
}
// With a region or a date in its name, and no dearer than without: money.ts takes the plain one.
for (const name of Object.keys(rows)) {
  const plain = plainOf(name);
  if (plain !== name && rows[plain]?.[0] >= rows[name][0]) delete rows[name];
}
const lines = Object.keys(rows)
  .toSorted()
  .map((name) => `${JSON.stringify(name)}:${JSON.stringify(rows[name])}`);
writeFileSync("src/prices.json", `{\n${lines.join(",\n")}\n}\n`);
console.log(`${lines.length} models.`);
