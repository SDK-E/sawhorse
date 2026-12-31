import { action, asProject } from "@sdk-e/sawhorse-core";
import { notify, type Way } from "../src/index.ts";
import { address } from "../src/models.ts";
import { build } from "./house.ts";

export const MANY = 60;
/** Tells it all in one call, by mail and by a way of the project. */
export const tellMany = action({
  name: "tell-many",
  execute: async () => {
    await asProject(() => address.create({ owner: "ana", channel: "letter", to: "12 Elm Road" }));
    for (let i = 0; i < MANY; i++)
      await notify("ana", { title: `word ${i}`, channels: ["mail", "letter"] });
  },
});
const post = async (url: string, what: unknown): Promise<void> => {
  const said = await fetch(url, { method: "POST", body: JSON.stringify(what) });
  if (!said.ok) throw new Error("away");
};
/** The same project in as many programs as one likes. */
export const program = (database: string, company: string, works = true) => {
  const letter: Way = {
    kind: "way",
    name: "letter",
    execute: ({ title, key }) => post(`${company}/letter`, { subject: title, key }),
  };
  return build(
    { mail: (mail) => post(`${company}/mail`, mail), ways: () => [letter] },
    { more: [tellMany], database, works },
  );
};
const [, file = "", database, company] = process.argv;
if (file.endsWith("worker.ts")) await program(database!, company!);
