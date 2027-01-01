import { afterAll, beforeAll, expect, test } from "vitest";
import { post } from "../src/send.ts";
import { listener } from "./house.ts";

let other: Awaited<ReturnType<typeof listener>>;
beforeAll(async () => void (other = await listener()));
afterAll(() => other.close());
const letter = (url: string) => ({
  url,
  id: "1",
  body: "{}",
  secrets: [`whsec_${btoa("x".repeat(32))}`],
});

test("nothing inside one's own house is asked, by number or by a name that leads there", async () => {
  const port = new URL(other.url).port;
  const inside = [
    other.url,
    `http://localhost:${port}`,
    `http://[::1]:${port}`,
    `http://[::ffff:127.0.0.1]:${port}`,
    `http://0.0.0.0:${port}`,
    "http://169.254.169.254/latest/meta-data",
    "http://10.0.0.1",
    "http://192.168.1.1",
  ];
  for (const url of inside) expect((await post(letter(url), false)).status, url).toBe(0);
  expect(other.heard).toEqual([]);
  expect((await post(letter(other.url), true)).status).toBe(200);
});

test("nobody is sent on to another address", async () => {
  other.state.status = 302;
  other.state.headers = { location: `${other.url}/elsewhere` };
  const before = other.heard.length;
  expect((await post(letter(other.url), true)).status).toBe(302);
  expect(other.heard).toHaveLength(before + 1);
});
