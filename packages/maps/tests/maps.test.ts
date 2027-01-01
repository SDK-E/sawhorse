import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, expect, test } from "vitest";
import { createMachine, type Machine } from "@sdk-e/sawhorse-core";
import { finderOf } from "../src/find.ts";
import { distance, findPlace, maps } from "../src/index.ts";

const paris = { latitude: 48.8566, longitude: 2.3522 };
let machine: Machine;
const asked: { url: string; agent: string | undefined; at: number }[] = [];
const service = createServer((request, response) => {
  asked.push({ url: request.url!, agent: request.headers["user-agent"], at: Date.now() });
  const found = [{ display_name: "Paris, France", lat: "48.8566", lon: "2.3522" }];
  response.end(JSON.stringify(request.url!.includes("Nowhere") ? [] : found));
});
const address = () => `http://localhost:${(service.address() as AddressInfo).port}/search?key=k`;

beforeAll(async () => {
  machine = await createMachine({ database: "memory:", find: () => undefined });
  await new Promise<void>((done) => void service.listen(0, done));
}, 60_000);
afterAll(async () => {
  service.close();
  await machine.close();
});

const begun = async (options: Parameters<typeof maps>[0]) => {
  const here = { machine, name: "Club", url: "https://club.example" };
  const made = await maps(options).begin(here as never);
  const get = async (path: string) =>
    (await made.answer!(
      new Request(`https://club.example/api/maps/${path}`),
      async () => ({ who: "guest:1" }) as never,
    )) as Response;
  return { ...made, get };
};

test("how far two places are from each other", () => {
  expect(distance(paris, { latitude: 45.764, longitude: 4.8357 })).toBeCloseTo(391.5, 0);
  expect(distance(paris, paris)).toBe(0);
  // Over the line where the days change, not around the earth.
  const suva = { latitude: -18, longitude: 179.9 };
  expect(distance(suva, { latitude: -18, longitude: -179.9 })).toBeCloseTo(21.2, 0);
});

test("a name is looked for once, with the key and the name of the project", async () => {
  const look = finderOf(
    { service: address(), perSecond: 50 },
    machine,
    "Club (https://club.example)",
  );
  const found = [{ name: "Paris, France", at: paris }];
  expect(await look("  paris ", "fr")).toEqual(found);
  expect(await look("Paris", "fr")).toEqual(found);
  expect(await look("Nowhere", "fr")).toEqual([]);
  expect(await look("x", "fr")).toEqual([]);
  expect(asked.map(({ url }) => url)).toEqual([
    "/search?key=k&q=paris&format=json&limit=5",
    "/search?key=k&q=Nowhere&format=json&limit=5",
  ]);
  expect(asked[0]!.agent).toBe("Club (https://club.example)");
});

const find = async () => findPlace.execute({ words: "Paris" }, {} as never);
test("an agent finds places too, once a service is named", async () => {
  await expect(find()).rejects.toThrow("Say who finds places");
  const { things } = await begun({ find: { service: address(), perSecond: 50 } });
  expect(things).toEqual([findPlace]);
  expect(await find()).toEqual([{ name: "Paris, France", at: paris }]);
});

test("never more than one question a second, from two servers together", async () => {
  asked.length = 0;
  const [one, other] = [1, 2].map(() => finderOf({ service: address() }, machine, "Club"));
  await Promise.all([one!("Lyon", "en"), other!("Nice", "en"), one!("Lille", "en")]);
  const seconds = asked.map(({ at }) => Math.floor(at / 1000));
  expect(new Set(seconds).size).toBe(3);
}, 15_000);

test("a style, its parts, and a map of one's own", async () => {
  const free = await begun({});
  const said = (await (await free.get("style?language=fr&dark")).json()) as Record<string, string>;
  expect(said).toMatchObject({ style: "https://tiles.openfreemap.org/styles/dark", finds: false });
  for (const part of ["worker.js", "map.css"]) {
    const given = await free.get(`${said["parts"]!.split("/").at(-1)}/${part}`);
    expect((await given.text()).length).toBeGreaterThan(50_000);
  }
  await expect(free.get("1/package.json")).rejects.toThrow("nothing here");
  await expect(free.get("find?words=paris")).rejects.toThrow("nothing here");

  const own = await begun({ file: new URL("small.pmtiles", import.meta.url).pathname });
  await own.ready!();
  const { style } = (await (await own.get("style?language=fr")).json()) as never as {
    style: { sources: { map: object }; layers: unknown[] };
  };
  expect(style.sources.map).toMatchObject({ tiles: ["/api/maps/tiles/{z}/{x}/{y}"], maxzoom: 0 });
  expect(style.layers.length).toBeGreaterThan(20);
  const tile = await own.get("tiles/0/0/0");
  expect(tile.headers.get("content-encoding")).toBe("gzip");
  expect((await tile.arrayBuffer()).byteLength).toBeGreaterThan(20);
  for (const gone of ["tiles/3/1/1", "tiles/0/5/0", "tiles/a/0/0", "tiles/99/0/0"])
    expect((await own.get(gone)).status).toBe(204);
  const missing = await begun({ file: "nowhere.pmtiles" });
  await expect(missing.ready!()).rejects.toThrow("nowhere.pmtiles");
});
