import { afterAll, beforeAll, expect, test } from "vitest";
import { storage } from "@sdk-e/sawhorse-files";
import { paper, writerFor } from "../src/index.ts";
import { build, invoice, line, PIXEL, textOf, type House } from "./house.ts";

const bill = paper({
  name: "invoice",
  of: (id) => invoice.get(id, { with: { lines: line } }),
  title: (one) => `Invoice ${one.number}`,
  language: "de",
  zone: "Europe/Berlin",
  draw: (one, { money, day }) => (
    <>
      <h1>Rechnung {one.number}</h1>
      <p>
        {one.to}, {day(one.day)}. <a href="/terms">Terms</a>
      </p>
      {one.photo && <img src={`/api/files/${one.photo}`} alt="" />}
      <table>
        <tbody>
          {one.lines.map(({ id, says, price }) => (
            <tr key={id}>
              <td>{says}</td>
              <td className="number">{money(price, "EUR")}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  ),
});

let house: House;
let id: string;
beforeAll(async () => {
  house = await build({ papers: [bill] });
  id = await house.run(async () => {
    const photo = await storage.put("photo.png", PIXEL);
    const made = await invoice.create({
      number: "7/ä",
      to: "Bo",
      day: "2027-05-03",
      photo: photo.id,
    });
    await line.create({ invoice: made.id, says: "Chair", price: 1234.5 });
    return made.id;
  });
});
afterAll(() => house.close());

test("a paper is made from its record with what comes along, in its language", async () => {
  const said = await house.ask(`/invoice/${id}`);
  expect(said.headers.get("content-type")).toBe("application/pdf");
  expect(said.headers.get("cache-control")).toBe("private, no-store");
  expect(said.headers.get("content-disposition")).toBe(
    "inline; filename=\"Invoice 7__.pdf\"; filename*=UTF-8''Invoice%207%2F%C3%A4.pdf",
  );
  const file = await said.bytes();
  const [page] = await textOf(file);
  expect(page).toContain("Rechnung 7/ä");
  expect(page).toContain("3. Mai 2027");
  expect(page).toMatch(/Chair\s*1\.234,50\s€/);
  expect(Buffer.from(file).toString("latin1")).toContain("https://shop.example/terms");
});

test("with ?download it is saved instead of shown, and .pdf behind the number is fine", async () => {
  const said = await house.ask(`/invoice/${id}.pdf?download`);
  expect(said.headers.get("content-disposition")).toMatch(/^attachment; /);
});

test("who may not read the record gets no paper", async () => {
  for (const who of ["bob", "guest:1"])
    await expect(house.ask(`/invoice/${id}`, { who })).rejects.toMatchObject({ code: "not_found" });
});

test("another name, a wrong number and a POST find nothing, and a key only makes what it is for", async () => {
  for (const path of [`/letter/${id}`, "/invoice/nonsense", "/invoice", "/"])
    await expect(house.ask(path)).rejects.toMatchObject({ code: "not_found" });
  await expect(house.ask(`/invoice/${id}`, { method: "POST" })).rejects.toMatchObject({
    code: "not_found",
  });
  const path = `/invoice/${id}`;
  await expect(house.ask(path, { actions: ["run"] })).rejects.toMatchObject({ code: "forbidden" });
  expect((await house.ask(path, { actions: ["pdf-invoice"] })).status).toBe(200);
});

test("an action makes the same file, to keep or to send", async () => {
  const size = await house.run(async () => {
    const { title, content } = await bill.make(id);
    return `${title}: ${content.length > 1000}`;
  });
  expect(size).toBe("Invoice 7/ä: true");
});

test("numbers and days are written as the language does, and what is empty stays empty", () => {
  const { money, number, day, time } = writerFor("en-GB", "Asia/Tokyo");
  expect([money(5, "GBP"), number(0.5, { style: "percent" })]).toEqual(["£5.00", "50%"]);
  expect([money(null, "GBP"), day(undefined)]).toEqual(["", ""]);
  expect(day("2027-05-03")).toBe("3 May 2027");
  expect(time("2027-05-03T20:00:00Z")).toBe("4 May 2027 at 05:00");
});
