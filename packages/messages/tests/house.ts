import { createServer, type IncomingMessage, type Server } from "node:http";
import { type AddressInfo, createServer as createTcp } from "node:net";
import {
  action,
  asProject,
  createMachine,
  type Action,
  type Machine,
  type Model,
} from "@sdk-e/sawhorse-core";
import { address } from "../src/models.ts";
import { createMessages, type Mail, type MessagesOptions } from "../src/index.ts";

export const PEOPLE: Record<string, { email: string; roles: string[] }> = {
  ana: { email: "ana@example.test", roles: ["keeper"] },
  ben: { email: "ben@example.test", roles: [] },
};
type Messages = Awaited<ReturnType<typeof createMessages>>;
export interface House {
  machine: Machine;
  messages: Messages;
  mails: Mail[];
  /** Runs this as that person, and gives what became of it. */
  run: (who: string | null, execute: Action["execute"], input?: unknown) => Promise<any>;
  /** One of the actions a page may use. */
  press: (who: string, name: string, input?: unknown) => Promise<any>;
  inbox: (who: string) => Promise<any[]>;
  close: () => Promise<void>;
}
/** A project with messages, whose mails end in a list. */
export async function build(
  options: Partial<MessagesOptions> = {},
  {
    more = [],
    models = [],
    database = "file:",
    works: doesWork = true,
  }: { more?: Action[]; models?: Model[]; works?: boolean; database?: string } = {},
): Promise<House> {
  const works = new Map<string, Action>(more.map((one) => [one.name, one]));
  let messages: Messages | undefined;
  const machine = await createMachine({
    database,
    find: (name) => works.get(name) ?? messages?.actions.find((one) => one.name === name),
  });
  const mails: Mail[] = [];
  messages = await createMessages({
    machine,
    name: "Tools",
    url: "https://tools.example",
    mail: async (mail) => void mails.push(mail),
    // Asks the database, as a project does.
    emailOf: async (who) => (await machine.rows("select 1")) && PEOPLE[who]?.email,
    having: async (role) => Object.keys(PEOPLE).filter((one) => PEOPLE[one]!.roles.includes(role)),
    patience: 0,
    ...options,
  });
  await machine.apply([...models, ...messages.models, ...messages.actions, ...more]);
  if (doesWork) machine.work();
  let n = 0;
  const run: House["run"] = async (who, execute, input = null) => {
    const made = action({ name: `work-${++n}`, execute });
    works.set(made.name, made);
    return machine.settled((await machine.start(made, input, { who })).id);
  };
  return {
    machine,
    messages,
    mails,
    run,
    press: async (who, name, input = {}) => {
      const made = messages!.actions.find((one) => one.name === name)!;
      return machine.settled((await machine.start(made, input, { who })).id);
    },
    inbox: (who) => machine.read({ who }, () => (messages!.models[0] as Model).list()),
    close: () => machine.close(),
  };
}

export async function until<T>(look: () => T | Promise<T>, ms = 5000): Promise<NonNullable<T>> {
  for (const end = Date.now() + ms; ;) {
    const found = await look();
    if (found) return found as NonNullable<T>;
    if (Date.now() > end) throw new Error(`Nothing came: ${look}`);
    await new Promise((go) => setTimeout(go, 20));
  }
}

/** The list, once there is something in it. */
export const some = async <T>(look: () => T[]): Promise<T[]> =>
  until(() => (look().length > 0 ? look() : undefined));

export interface Heard {
  path: string;
  headers: IncomingMessage["headers"];
  body: Buffer;
}
/** A company that writes down what it is asked. */
export async function company(
  answer: (heard: Heard) => { status?: number; json?: unknown } = () => ({}),
) {
  const heard: Heard[] = [];
  const server: Server = createServer(async (asked, said) => {
    const pieces: Buffer[] = [];
    for await (const piece of asked) pieces.push(piece as Buffer);
    const one = { path: asked.url!, headers: asked.headers, body: Buffer.concat(pieces) };
    heard.push(one);
    const { status = 200, json = {} } = answer(one);
    said.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(json));
  });
  await new Promise<void>((ready) => server.listen(0, "127.0.0.1", ready));
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  return { heard, url, close: () => (server.closeAllConnections(), server.close()) };
}

/** A mail server that takes everything and keeps it. */
export async function mailServer() {
  const got: string[] = [];
  const server = createTcp((socket) => {
    let [data, all] = [false, ""];
    socket.write("220 here\r\n");
    socket.on("error", () => {});
    socket.on("data", (piece) => {
      all += piece.toString();
      if (data) {
        if (!all.includes("\r\n.\r\n")) return;
        got.push(all);
        [data, all] = [false, ""];
        return void socket.write("250 kept\r\n");
      }
      for (const line of all.split("\r\n").slice(0, -1)) {
        data = line === "DATA";
        socket.write(data ? "354 go on\r\n" : line === "QUIT" ? "221 bye\r\n" : "250 ok\r\n");
      }
      all = "";
    });
  });
  await new Promise<void>((ready) => server.listen(0, "127.0.0.1", ready));
  return {
    got,
    url: `smtp://127.0.0.1:${(server.address() as AddressInfo).port}`,
    close: () => server.close(),
  };
}

/** Somebody who can be reached at this address. */
export const livesAt = (house: House, owner: string, channel: string, to: string) =>
  house.run(null, () => asProject(() => address.create({ owner, channel, to })));
