import { afterEach, expect, test } from "vitest";
import { Room } from "../src/room.ts";

const rooms: Room[] = [];
const open = (...given: ConstructorParameters<typeof Room>) => {
  const room = new Room(...given);
  rooms.push(room);
  return room;
};
afterEach(() => rooms.splice(0).forEach((room) => room.close()));
const text = (bytes: Uint8Array | undefined) => new TextDecoder().decode(bytes);

test("Python, JavaScript and the shell work on the same files, which stay", async () => {
  const room = open();
  const first = await room.run({
    command: `python3 -c "
import csv
rows = list(csv.DictReader(open('sales.csv')))
open('sum.txt', 'w').write(str(sum(int(row['sold']) for row in rows)))
print(len(rows), 'rows')"`,
    files: { "sales.csv": "town,sold\nLyon,3\nNîmes,4\n" },
  });
  expect(first).toMatchObject({ output: "2 rows\n", errors: "", code: 0 });
  const next = await room.run({
    command: `js-exec -c "console.log(Number(require('fs').readFileSync('/work/sum.txt', 'utf8')) * 2)"; cut -d, -f1 sales.csv | tail -1`,
    keep: ["sum.txt", "chart.png"],
  });
  expect(next.output).toBe("14\nNîmes\n");
  expect(text(next.files["sum.txt"])).toBe("7");
  expect(next.errors).toBe("chart.png isn't there, so it wasn't kept.");
});

test("nothing of the computer is inside: no files, no keys, no network", async () => {
  process.env["SECRET_OF_A_TEST"] = "a key";
  const room = open();
  const said = await room.run({
    command: [
      `cat /etc/passwd`,
      `env`,
      `python3 -c "import os; print(dict(os.environ)); print(os.listdir('/'))"`,
      `python3 -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:1')"`,
      `js-exec -c "console.log(JSON.stringify(process.env)); fetch('http://127.0.0.1:1')"`,
      `curl http://127.0.0.1:1`,
    ].join("; "),
  });
  expect(said.output + said.errors).not.toContain("a key");
  expect(said.output).not.toContain("root:");
  expect(said.errors).toContain("curl: command not found");
});

test("what takes too long or too much is stopped, and the next one works again", async () => {
  const room = open({ seconds: 2, memory: 300 });
  const long = await room.run({ command: `python3 -c "while True: pass"` });
  expect(long.code).not.toBe(0);
  const much = await room.run({
    command: `python3 -c "x = [bytearray(10**7) for _ in range(150)]"`,
  });
  expect(much).toMatchObject({ code: 1, errors: expect.stringContaining("more than 300 MB") });
  expect(await room.run({ command: "echo back" })).toMatchObject({ output: "back\n", code: 0 });
}, 30_000);
