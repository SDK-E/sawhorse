import { action, asProject, sql, type Action } from "@sdk-e/sawhorse-core";
import { afterAll, beforeAll, expect, test } from "vitest";
import { incomingMail, receivedFile, receivedMail } from "../src/index.ts";
import { build, letter, parts, type House } from "./house.ts";

let house: House;
beforeAll(async () => {
  house = await build({ key: "secret" });
});
afterAll(() => house.close());

test("only who has the key hands one over", async () => {
  await expect(house.hand(letter({}), { authorization: "Bearer other" })).rejects.toThrow("key");
  await expect(house.hand("")).rejects.toThrow("empty");
  const basic = `Basic ${btoa("mail:secret")}`;
  expect(await (await house.hand(letter({}), { authorization: basic })).json()).toMatchObject({
    kind: "person",
    new: true,
  });
});

test("the framework lets a mail of this size reach it", async () => {
  expect([incomingMail().maxSize, incomingMail({ maxSize: 5 }).maxSize]).toEqual([40_000_000, 5]);
});

test("the same mail is kept once, with what was attached", async () => {
  const mail = parts(
    "multipart/mixed",
    { "Message-ID": "<2@friends.example>" },
    ["Content-Type: text/plain", "The bill\0"],
    ['Content-Type: text/csv; name="bill.csv"\r\nContent-Disposition: attachment', "a,b"],
  );
  const first = await (await house.hand(mail)).json();
  const [again, elsewhere] = [
    await (await house.hand(mail)).json(),
    // One mail to two addresses comes twice, and is for both.
    await (await house.hand(mail, { to: "other@tools.example" })).json(),
  ];
  expect(again).toEqual({ ...first, new: false });
  expect(elsewhere.new).toBe(true);
  const kept = await house.see(() => receivedFile.list({ where: { mail: first.id } }));
  expect(kept.map(({ name }) => name)).toEqual(["bill.csv"]);
  expect((await house.see(() => receivedMail.get(first.id))).text).toBe("The bill");
});

test("nobody but the project reads them", async () => {
  const seen = await house.machine.read({ who: "ana" }, () => receivedMail.list());
  expect(seen).toEqual([]);
});

test("old mails go, however many there are", async () => {
  await house.hand(letter({ "Message-ID": "<old@friends.example>" }));
  const many = `insert into received_mail select (jsonb_populate_record(null::received_mail, to_jsonb(one)
      || jsonb_build_object('id', 'old' || n, 'mark', 'old' || n, 'created', '2020-01-01'))).*
    from (select * from received_mail limit 1) one, generate_series(1, 1005) n`;
  const flood = action({ name: "flood", execute: () => asProject(() => sql(many)) });
  house.things.set(flood.name, flood);
  const press = async (made: Action) =>
    house.machine.settled((await house.machine.start(made, null, { who: null })).id);
  await press(flood);
  const { output } = await press(house.things.get("forget-received-mails") as Action);
  expect(output).toBe(1005);
});
