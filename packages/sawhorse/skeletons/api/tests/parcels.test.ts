import { expect, test } from "vitest";
import { person } from "sawhorse/test";
import { findParcel } from "../src/actions/find-parcel.ts";
import { moveParcel } from "../src/actions/move-parcel.ts";
import { sendParcel } from "../src/actions/send-parcel.ts";

test("a parcel has a price, and only a courier moves it", async () => {
  const shop = await person("shop@post.example");
  const courier = await person("lee@post.example", "courier");
  const { id, cents } = await shop.run(sendParcel, { to: "Ana", city: "Lyon", grams: 1500 });
  expect(cents).toBe(730);

  await expect(shop.run(moveParcel, { id, state: "delivered" })).rejects.toThrow();
  await courier.run(moveParcel, { id, state: "delivered" });
  expect(await shop.run(findParcel, { id })).toMatchObject({ state: "delivered" });
});

test("a program does what its key is for, and nothing else", async () => {
  const shop = await person("shop@post.example");
  const { id } = await shop.run(sendParcel, { to: "Ana", city: "Lyon", grams: 1500 });
  const metadata = { actions: ["find-parcel"] };
  const made = await shop.ask("/api/auth/api-key/create", { name: "till", metadata });
  const { key } = (await made.json()) as { key: string };

  const program = await person();
  const headers = { authorization: `Bearer ${key}` };
  const ask = (path: string, body?: object) => program.ask(`/api/actions/${path}`, body, headers);
  expect(await (await ask(`find-parcel?id=${id}`)).json()).toMatchObject({ to: "Ana" });
  expect((await ask("move-parcel", { id, state: "delivered" })).status).toBe(403);
});
