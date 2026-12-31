import { expect, test } from "vitest";
import { person } from "sawhorse/test";
import { decide } from "../src/actions/decide.ts";
import { suggestIdea } from "../src/actions/suggest-idea.ts";
import { voteFor } from "../src/actions/vote-for.ts";
import { idea } from "../src/models/idea.ts";
import { vote } from "../src/models/vote.ts";

test("everybody has one vote, and only a keeper decides", async () => {
  const ana = await person("ana@club.example");
  const kim = await person("kim@club.example", "keeper");
  const { id } = await ana.run(suggestIdea, { title: "A longer table" });

  expect(await kim.run(voteFor, { idea: id })).toEqual({ voted: true });
  expect(await kim.run(voteFor, { idea: id })).toEqual({ voted: false });
  expect(await ana.run(() => vote.count())).toBe(0);

  await expect(ana.run(decide, { id, state: "planned" })).rejects.toThrow();
  await kim.run(decide, { id, state: "planned" });
  expect(await ana.run(() => idea.get(id))).toMatchObject({ state: "planned" });
});
