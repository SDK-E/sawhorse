import { expect, test } from "vitest";
import { person } from "sawhorse/test";
import { writeToUs } from "../src/actions/write-to-us.ts";
import { letter } from "../src/models/letter.ts";

test("anybody can write to us, and no other guest reads it", async () => {
  const guest = await person();
  const other = await person();
  const editor = await person("mo@site.example", "editor");
  const words = { name: "Ana", email: "ana@site.example", message: "I like your notes." };
  await guest.run(writeToUs, words);

  expect(await other.run(() => letter.count())).toBe(0);
  expect(await editor.run(() => letter.list())).toMatchObject([words]);
});
