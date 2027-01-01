import { afterEach, expect, test } from "vitest";
import { readSpreadsheet, spreadsheets } from "../src/index.ts";
import { build, type House } from "./house.ts";

let house: House;
afterEach(async () => house?.close());
const sheetOf = async (answer: Response) =>
  readSpreadsheet(new Uint8Array(await answer.arrayBuffer()));
/** Waits for the lines of a file to be kept. */
const taken = async (answer: Response) => {
  const { call } = (await answer.json()) as { call: string };
  await house.machine.settled(call);
  return (await house.ask(`/calls/${call}`)).json();
};
const members = () =>
  house.run(async () =>
    (await house.models.member.list({ order: "name" })).map(({ name }) => name),
  );

test("a model becomes an Excel file: labels above, links by name, money as a number, hours of the place", async () => {
  house = await build();
  await house.run(async () => {
    const ann = await house.models.member.create({ name: "Ann", born: "1990-05-01" });
    await house.models.payment.create({
      member: ann.id,
      price: 12.5,
      paidAt: "2026-07-01T16:30:00Z",
      about: "=SUM(A1)",
    });
  });
  const answer = await house.ask("/payment.xlsx?zone=Europe/Paris");
  expect(answer.headers.get("content-disposition")).toMatch(
    /^attachment; filename="payment-\d{4}-\d\d-\d\d\.xlsx"$/,
  );
  expect(await sheetOf(answer)).toEqual([
    ["Member", "Price (EUR)", "Paid at", "About"],
    ["Ann", 12.5, new Date("2026-07-01T18:30:00Z"), "=SUM(A1)"],
  ]);
  const csv = await house.ask(
    "/member.csv?options=" + encodeURIComponent('{"columns":["name","born"]}'),
  );
  expect(await csv.text()).toBe("Name,Born\r\nAnn,1990-05-01\r\n");
});

test("a file holds what the person may see, and nothing else", async () => {
  house = await build();
  await house.run(() => house.models.note.create({ text: "secret" }));
  expect(await (await house.ask("/note.csv")).text()).toContain("secret");
  expect(await (await house.ask("/note.csv", { who: "ben" })).text()).not.toContain("secret");
  await expect(house.ask("/note.csv", { actions: ["list-member"] })).rejects.toThrow("This key");
  await expect(house.ask("/nothing.csv")).rejects.toThrow("nothing at this address");
  await expect(house.ask("/member.csv?options=[1")).rejects.toThrow("options is JSON");
  await expect(house.ask('/member.csv?options={"columns":["shoe"]}')).rejects.toThrow(
    'no field "shoe"',
  );
});

test("a file is checked line by line before anything is kept", async () => {
  house = await build();
  const body = "Name;BORN;Kind;Shoe\nAnn;31/12/1990;Half price;38\n\nB;yesterday;full;40\n";
  const said = await (await house.ask("/read?action=add-member", { body })).json();
  expect(said).toMatchObject({ columns: ["Name", "BORN", "Kind", "Shoe"], lines: 2, right: 1 });
  expect(
    said.fields.map(({ name, column }: { name: string; column: number }) => [name, column]),
  ).toEqual([
    ["name", 0],
    ["born", 1],
    ["kind", 2],
    ["pays", null],
  ]);
  expect(said.wrong).toEqual([
    { field: "Name", message: "Write at least 2 characters.", lines: [4] },
    { field: "Born", message: expect.any(String), lines: [4] },
  ]);
  expect(said.call).toBeUndefined();
  expect(await members()).toEqual([]);
});

test("the right lines are kept, each once, and a column can be chosen by hand", async () => {
  house = await build();
  const body = `Who\n${Array.from({ length: 45 }, (_, i) => `Member ${i + 10}`).join("\n")}\nX\n`;
  const columns = encodeURIComponent('{"name":0}');
  const answer = await house.ask(`/read?action=add-member&take=yes&columns=${columns}`, { body });
  expect(await taken(answer)).toEqual({
    status: "done",
    trouble: null,
    done: 45,
    filled: { added: 45, wrong: [] },
  });
  const kept = await members();
  expect(new Set(kept).size).toBe(45);
  expect(kept).toHaveLength(45);
});

test("a link is found by the name people see, and two of one name are not guessed", async () => {
  house = await build();
  await house.run(async () => {
    for (const name of ["Zoé", "Ben", "Ben"]) await house.models.member.create({ name });
  });
  const body = "Member,Price (EUR)\nzoe,5\nBen,6\nCarl,7\nBen,8\n";
  const said = await (await house.ask("/read?action=add-payment", { body })).json();
  expect(said.right).toBe(1);
  expect(said.wrong).toEqual([
    { field: "Member", message: 'There are several called "Ben".', lines: [3, 5] },
    { field: "Member", message: 'There is no member called "Carl".', lines: [4] },
  ]);
});

test("only the actions named in the configuration can be filled", async () => {
  house = await build({ fill: ["add-member"] });
  await expect(house.ask("/read?action=add-payment", { body: "a" })).rejects.toThrow(
    "nothing at this address",
  );
  await expect(
    house.ask("/read?action=add-member", { body: "a", actions: ["run"] }),
  ).rejects.toThrow("This key");
  await expect(build({ fill: ["add-membr"] })).rejects.toThrow('no action "add-membr"');
});

test("who may not do the action can't fill it with a file, nor look into one", async () => {
  house = await build();
  const body = "Name\nAnn";
  for (const path of ["/read?action=add-member", "/read?action=add-member&take=yes"])
    await expect(house.ask(path, { body, who: "guest:1" })).rejects.toThrow("Sign in first");
  const straight = house.machine.start(
    house.find("add-member-from-a-file"),
    { lines: [] },
    { who: "guest:1" },
  );
  await expect(straight).rejects.toThrow("Sign in first");
});

test("nobody else is told how far it is, and a file with too many lines is refused", async () => {
  house = await build({ fill: ["add-member"], maxLines: 2 });
  const answer = await house.ask("/read?action=add-member&take=yes", { body: "Name\nAnn" });
  const { call } = await answer.json();
  await expect(house.ask(`/calls/${call}`, { who: "ben" })).rejects.toThrow(
    "nothing at this address",
  );
  await expect(house.ask("/read?action=add-member", { body: "Name\na\nb\nc\n" })).rejects.toThrow(
    "2 lines",
  );
  expect(spreadsheets().maxSize).toBe(10_000_000);
});
