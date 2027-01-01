import { createECDH, randomBytes } from "node:crypto";
import { createRequire } from "node:module";
import { asProject } from "@sdk-e/sawhorse-core";
import { afterEach, expect, test } from "vitest";
import { notify } from "../src/index.ts";
import { address } from "../src/models.ts";
import { build, company, until, type House } from "./house.ts";

const ece = createRequire(createRequire(import.meta.url).resolve("web-push"))("http_ece");
let house: House;
afterEach(() => house?.close());

test("push: a browser can read it, one that is gone is forgotten, and then a mail goes", async () => {
  let gone = false;
  const service = await company(() => ({ status: gone ? 410 : 201 }));
  house = await build();
  const mine = createECDH("prime256v1");
  const auth = randomBytes(16);
  const keys = { p256dh: mine.generateKeys("base64url"), auth: auth.toString("base64url") };
  expect(
    (
      await house.press("ana", "connect-notifications", {
        channel: "push",
        browser: { endpoint: "https://fcm.googleapis.com/x", keys },
      })
    ).status,
  ).toBe("done");
  // The service of this test stands on this computer, which no page could name.
  await house.run(null, () =>
    asProject(async () => {
      for (const { id } of await address.list())
        await address.change(id, { to: JSON.stringify({ endpoint: `${service.url}/x`, keys }) });
    }),
  );
  await house.run(null, () => notify("ana", { title: "Late", about: "loan-1", url: "/loans/1" }));
  const { headers, body } = await until(() => service.heard[0]);
  expect(headers["authorization"]).toMatch(/^vapid t=/);
  const text = ece
    .decrypt(body, { version: "aes128gcm", privateKey: mine, authSecret: auth })
    .toString();
  expect(JSON.parse(text)).toMatchObject({ title: "Late", about: "loan-1", url: "/loans/1" });
  expect(house.mails).toEqual([]);
  const get = async (path: string) =>
    house.messages.handler(new Request(`https://tools.example/api/messages/${path}`));
  const { key } = await (await get("push")).json();
  expect((await (await get("push")).json()).key).toBe(key);
  expect(headers["authorization"]).toContain(key);
  expect(await (await get("worker.js")).text()).toContain("showNotification");
  // Theirs in an organization as well, and nobody else's with a name that begins the same.
  await house.run(null, () => notify("ana@club", { title: "In the club" }));
  await until(() => service.heard.length === 2);
  await house.run(null, () => notify("an@club", { title: "Somebody else" }));
  gone = true;
  await house.run(null, () => notify("ana", { title: "Later" }));
  await until(() => house.mails.length === 1);
  expect(await house.machine.read({ who: "ana" }, () => address.list())).toEqual([]);
  service.close();
});

test("push: only an address outside of our own network is taken", async () => {
  house = await build();
  const keys = { p256dh: "x", auth: "x" };
  const refused = (endpoint: string) =>
    house
      .press("ana", "connect-notifications", { channel: "push", browser: { endpoint, keys } })
      .catch((error) => error.code);
  expect(await refused("http://push.example.test/x")).toBe("invalid_input");
  expect(await refused("https://127.0.0.1/x")).toBe("invalid_input");
  expect(await refused("https://localhost/x")).toBe("invalid_input");
  expect(await refused("https://push.example.test/x")).toBe("invalid_input");
});
