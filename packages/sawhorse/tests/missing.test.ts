import { expect, test } from "vitest";
import { agent, smtp } from "../src/index.ts";
import { missingMail, missingModel } from "../src/project.ts";

test("a mail server without an address is missing, as no mail server is", () => {
  const from = "Workshop <hello@workshop.example>";
  const said = ["", "smtp://mail:1025"].map((at) =>
    missingMail({ mail: { from, provider: smtp(at) } }),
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
