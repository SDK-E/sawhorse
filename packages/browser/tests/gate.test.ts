import { request } from "node:http";
import { createServer, type AddressInfo } from "node:net";
import { expect, test, vi } from "vitest";
import { Gate } from "../src/gate.ts";

// A name with two addresses, and nobody answers at the first: a server without IPv6.
vi.mock("node:dns/promises", () => ({
  lookup: async () => [
    { address: "::1", family: 6 },
    { address: "127.0.0.1", family: 4 },
  ],
}));

const through = (gate: string, path: string) =>
  new Promise<string>((done, failed) => {
    const on = request(gate, { path, agent: false }, (answer) => {
      let text = "";
      answer.on("data", (part) => (text += part)).on("end", () => done(text));
    });
    on.on("error", failed).end();
  });

test("a server that closes a line it had kept open doesn't cost the next page", async () => {
  // It promises to keep the line, and closes it as soon as something comes on it again.
  const server = createServer((line) => {
    line.on("error", () => line.destroy());
    line.once("data", () => {
      line.write("HTTP/1.1 200 OK\r\nconnection: keep-alive\r\ncontent-length: 4\r\n\r\nhere");
      line.once("data", () => line.destroy());
    });
  });
  await new Promise<void>((ready) => server.listen(0, "127.0.0.1", ready));
  const site = `127.0.0.1:${(server.address() as AddressInfo).port}`;
  const gate = new Gate([site]);
  const door = await gate.listen();
  for (const page of ["one", "two", "three"])
    expect(await through(door, `http://${site}/${page}`)).toBe("here");
  gate.close();
  server.close();
});

test("a name leads to the address that answers, not only to its first", async () => {
  const server = createServer((line) => {
    line.once("data", () =>
      line.end("HTTP/1.1 200 OK\r\nconnection: close\r\ncontent-length: 4\r\n\r\nhere"),
    );
  });
  await new Promise<void>((ready) => server.listen(0, "127.0.0.1", ready));
  const site = `shop.example:${(server.address() as AddressInfo).port}`;
  const gate = new Gate([site]);
  expect(await through(await gate.listen(), `http://${site}/`)).toBe("here");
  gate.close();
  server.close();
});

test("a name that leads nowhere public stays shut when it isn't one of the sites", async () => {
  const gate = new Gate([]);
  expect(await through(await gate.listen(), "http://shop.example/")).toContain(
    "isn't a public one",
  );
  gate.close();
});
