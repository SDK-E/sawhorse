import { expect, test } from "vitest";
import { agent, field, model, smtp } from "../src/index.ts";
import { missingBefore, missingMail, missingModel, notesOn } from "../src/project.ts";

test("a mail server without an address stops a release, and none at all is only said", async () => {
  const from = "Workshop <hello@workshop.example>";
  const said = await Promise.all(
    ["", "smtp://mail:1025"].map((at) =>
      missingBefore(import.meta.dirname, [], { mail: { from, provider: smtp(at) } }),
    ),
  );
  expect(said).toEqual([[expect.stringContaining("SMTP_URL")], []]);
  expect(missingMail({})).toEqual([expect.stringContaining("nobody can sign in")]);
});

test("only a project with an agent misses a model", () => {
  const helper = {
    kind: "agent",
    name: "helper",
    made: agent({ name: "helper" }),
    file: "helper.ts",
  };
  const said = [[], [helper]].map((things) => missingModel(things as never, { model: "stand-in" }));
  expect(said).toEqual([[], [expect.stringContaining("No model is named")]]);
});

const unkept = (name: string, fields: object) => ({
  kind: "model",
  name,
  made: model({ name, fields: fields as never, history: false }),
  file: `${name}.ts`,
});

test("whoever switches off the history of money hears of it, and not for a measurement", () => {
  const things = [
    unkept("fee", { price: field.money("EUR") }),
    unkept("reading", { degrees: field.number() }),
  ];
  const said = notesOn(things as never, {}).filter((line) => line.includes("history: false"));
  expect(said).toEqual([expect.stringMatching(/^fee says/)]);
});
