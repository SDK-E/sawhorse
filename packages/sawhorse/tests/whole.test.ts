import { execFileSync, spawn, spawnSync, type ChildProcess } from "node:child_process";
import {
  existsSync,
  globSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { createServer as createHttp, get, request } from "node:http";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import { afterAll, beforeAll, expect, test, vi } from "vitest";
import { TEMPLATES } from "../src/commands/new.ts";
import { signIn } from "../src/test.ts";
import { startPostgres } from "./postgres.ts";

/** What a live project may take. Raised only by who owns the shape: a framework grows a little each time, for good reasons. Nobody has signed in yet: that loads about 13 MB more. */
/** `inZone`: outside UTC the schedules load the tables of Intl. */
const LIMITS = {
  startsIn: 500,
  rests: 80,
  inZone: 86,
  draws: 110,
  server: 3700,
  page: 650,
} as const;

const OURS = join(import.meta.dirname, "..");
const folder = mkdtempSync(join(tmpdir(), "whole-"));
const project = join(folder, "shop");
let postgres: Awaited<ReturnType<typeof startPostgres>>;
let live: ChildProcess | undefined;

const sawhorse = (...args: string[]) =>
  spawnSync(process.execPath, [join(OURS, "dist/cli.js"), ...args], {
    cwd: args[0] === "new" ? folder : project,
    encoding: "utf8",
  });
const kilobytes = (files: string[]): number =>
  Math.round(files.reduce((sum, file) => sum + statSync(file).size, 0) / 1000);
const readsOf = (files: string): string =>
  globSync(join(project, files))
    .map((file) => readFileSync(file, "utf8"))
    .join();
const freePort = () =>
  new Promise<number>((go) => {
    const server = createServer().listen(0, () => {
      const { port } = server.address() as { port: number };
      server.close(() => go(port));
    });
  });

const OTHER = `import { tool } from "sawhorse";
export const other = tool({ name: "other", description: "Another", execute: () => 1 });\n`;

/** The least that has everything: an agent, its tool and a page. */
const FIRST: Readonly<Record<string, string>> = {
  "sawhorse.config.ts": `import { config } from "sawhorse";
export default config({ name: "shop", model: "anthropic/claude-sonnet-5-6" });\n`,
  "src/tools/roll-dice.ts": `import { randomInt } from "node:crypto";
import { tool, z } from "sawhorse";
export const rollDice = tool({
  name: "roll-dice", description: "Rolls dice with six sides",
  inputSchema: z.object({ count: z.number().int().min(1).max(20).default(1) }),
  execute: ({ count }) => ({ rolled: Array.from({ length: count }, () => randomInt(1, 7)) }),
});\n`,
  "src/agents/helper.ts": `import { agent } from "sawhorse";
import { rollDice } from "../tools/roll-dice.ts";
export const helper = agent({ name: "helper", instructions: "You are helpful and brief.", tools: { rollDice } });\n`,
  "src/pages/index.tsx": `import { Chat, Page } from "sawhorse/react";
import { helper } from "../agents/helper.ts";
export default () => <Page title="shop"><Chat agent={helper} /></Page>;\n`,
};

/** The project while one builds it, in a program of its own. */
async function develop() {
  const args = [join(OURS, "dist/cli.js"), "dev", "--port", String(await freePort())];
  const running = spawn(process.execPath, args, { cwd: project });
  const said = await new Promise<string>((go) =>
    running.stdout.once("data", (text) => go(`${text}`)),
  );
  return { running, url: /http:\S+?:\d+/.exec(said)![0] };
}

beforeAll(async () => {
  const tsc = join(OURS, "node_modules/@sdk-e/sawhorse-maker/node_modules/typescript/bin/tsc");
  const [compiler] = [
    tsc,
    ...globSync("node_modules/.pnpm/typescript@*/node_modules/typescript/bin/tsc", {
      cwd: OURS,
    }).map((file) => join(OURS, file)),
  ].filter((file) => statSync(file, { throwIfNoEntry: false }));
  execFileSync(process.execPath, [compiler!, "-p", "tsconfig.build.json"], { cwd: OURS });
  postgres = await startPostgres();
  sawhorse("new", "shop", "--template", "empty", "--no-install");
  for (const [file, text] of Object.entries(FIRST)) {
    mkdirSync(join(project, file, ".."), { recursive: true });
    writeFileSync(join(project, file), text);
  }
  mkdirSync(join(project, "node_modules/@ai-sdk"), { recursive: true });
  symlinkSync(OURS, join(project, "node_modules/sawhorse"));
  for (const name of ["react", "react-dom", "@ai-sdk/anthropic"])
    symlinkSync(join(OURS, "node_modules", name), join(project, "node_modules", name));
}, 60_000);
afterAll(async () => {
  live?.kill("SIGKILL");
  await postgres?.stop();
  rmSync(folder, { recursive: true, force: true });
});

test("a new project is found, and its agent uses its tool, without a key", () => {
  expect(JSON.parse(sawhorse("list", "--json").stdout)).toMatchObject([
    { kind: "agent", name: "helper" },
    { kind: "tool", name: "roll-dice" },
    { kind: "page", name: "/" },
    { kind: "page", name: "/sign-in", file: "sawhorse/sign-in" },
  ]);
  expect(sawhorse("list").stdout).toMatch(/tools\n {4}roll-dice +src\/tools\/roll-dice\.ts/);
  expect(sawhorse("lst").stderr).toBe("  ✗ There is no command lst. Do you mean list?\n");
  expect(sawhorse("run", "roll-dise").stderr).toContain("Do you mean roll-dice?");
  const { stdout, stderr, status } = sawhorse("chat", "helper", "Roll 3 dice");
  expect(stderr).toBe("");
  expect(stdout).toMatch(/roll-dice \{"count":3\} → \{"rolled":\[\d,\d,\d\]\}/);
  expect(status).toBe(0);
}, 20_000);

test("the window shows everything to whoever sits at this computer, and to nobody else", async () => {
  const { url, running } = await develop();
  try {
    const { things, pages } = await (await fetch(`${url}/_dev/all`)).json();
    expect(things).toContainEqual(
      expect.objectContaining({
        name: "roll-dice",
        shown: expect.objectContaining({ fields: [expect.objectContaining({ name: "count" })] }),
      }),
    );
    expect(pages).toContain("/");
    const elsewhere = await new Promise((go) =>
      get(`${url}/_dev/all`, { headers: { host: "shop.example" } }, ({ statusCode }) =>
        go(statusCode),
      ),
    );
    expect(elsewhere).toBe(403);
    // Another command beside it leaves alone what is ready for the browser.
    const ready = () =>
      readFileSync(join(project, "node_modules/.vite/deps/_metadata.json"), "utf8");
    const before = ready();
    expect(sawhorse("list").status).toBe(0);
    expect(ready()).toBe(before);
  } finally {
    running.kill();
  }
}, 20_000);

test("a job can be tried from the terminal, though it isn't one's own", () => {
  expect(sawhorse("make", "job", "nightly").status).toBe(0);
  const { stdout, stderr } = sawhorse("run", "nightly");
  rmSync(join(project, "src/jobs"), { recursive: true });
  expect(stderr).toBe("");
  expect(stdout).toContain('"done"');
}, 20_000);

const partOf = (name: string) => readFileSync(join(project, `src/parts/${name}.tsx`), "utf8");
test("an example of the kit is copied with those it leans on, and says what else it needs", () => {
  const { stdout } = sawhorse("make", "part", "tile-select");
  for (const name of ["tile-select", "image"]) expect(partOf(name)).not.toContain("@sdk-e");
  expect(stdout).toMatch(/pnpm add react-aria-components@\d/);
  expect(sawhorse("make", "part", "tile-select").stderr).toContain("is there already");
  expect(sawhorse("make", "part", "tile").stderr).toContain("Choose: ");
  expect(sawhorse("make", "part", "list").stdout).toMatch(
    /booking-calendar\n.*Free hours of rooms/,
  );
  sawhorse("make", "part", "booking-calendar");
  expect(partOf("booking-calendar")).toContain('from "sawhorse/helpers"');
  for (const name of ["tile-select", "image", "booking-calendar"])
    rmSync(join(project, `src/parts/${name}.tsx`));
}, 20_000);

const kept = () => globSync("node_modules/.vite/deps/sawhorse_*.js", { cwd: project }).length;
test("a list is made with all it needs, and a project that runs keeps its pages", async () => {
  const { url, running } = await develop();
  const files = ["models/boat.ts", "actions/boat.ts", "pages/boat.tsx"];
  const add = () =>
    fetch(`${url}/api/actions/create-boat`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ title: "Odette" }),
    });
  try {
    await vi.waitFor(() => expect(kept()).toBeGreaterThan(4), 10_000);
    const before = kept();
    expect(sawhorse("make", "list", "boat").stderr).toBe("");
    expect(sawhorse("list").stdout).toContain("create-boat");
    expect(kept()).toBe(before);
    await vi.waitFor(async () => expect((await add()).status).toBe(200), 10_000);
    expect(await (await fetch(`${url}/boat`)).text()).toContain("Create boat");
  } finally {
    running.kill();
    for (const file of files) rmSync(join(project, "src", file));
  }
}, 30_000);

test("what is wrong ends with the file and the repair", () => {
  writeFileSync(join(project, "src/agents/broken.ts"), "export const broken = 1;\n");
  const { stderr, status } = sawhorse("list");
  rmSync(join(project, "src/agents/broken.ts"));
  expect(stderr).toContain("src/agents/broken.ts exports broken, which is no agent.");
  expect(status).toBe(1);
}, 20_000);

test("another project stands in this one, and two of the same name are refused", () => {
  const desk = join(folder, "desk");
  const write = (file: string, text: string) => writeFileSync(join(desk, file), text);
  for (const one of ["src/pages", "src/tools"]) mkdirSync(join(desk, one), { recursive: true });
  symlinkSync(join(project, "node_modules"), join(desk, "node_modules"));
  write("src/pages/index.tsx", "export default () => null;\n");
  write("src/tools/other.ts", OTHER);
  const config = join(project, "sawhorse.config.ts");
  const before = readFileSync(config, "utf8");
  writeFileSync(config, before.replace("config({", 'config({ projects: { "/desk": "../desk" },'));
  try {
    expect(JSON.parse(sawhorse("list", "--json").stdout)).toMatchObject([
      { name: "helper" },
      { name: "roll-dice" },
      { name: "other", file: "../desk/src/tools/other.ts" },
      { name: "/" },
      { name: "/desk", file: "../desk/src/pages/index.tsx" },
      { name: "/sign-in" },
    ]);
    write("src/tools/other.ts", OTHER.replace('"other"', '"roll-dice"'));
    expect(sawhorse("list").stderr).toContain(
      'Two things are called "roll-dice": src/tools/roll-dice.ts and ../desk/src/tools/other.ts.',
    );
  } finally {
    writeFileSync(config, before);
  }
}, 20_000);

const READ = `import { skills } from "sawhorse";
export const readSkill = skills({ name: "read-NAME-skill", folder: "src/skills" });\n`;
const TELL = `import { action } from "sawhorse";
import { readSkill } from "../tools/read.ts";
export const told = action({ name: "told-NAME", execute: (_, context) => context.call(readSkill, { skill: "fold" }) });\n`;
/** A project with a skill, a tool that reads it and an action that uses the tool. */
function withSkill(name: string, at: string): void {
  const files = {
    "src/skills/fold/SKILL.md": "As in the NAME.",
    "src/tools/read.ts": READ,
    "src/actions/told.ts": TELL,
  };
  for (const [file, text] of Object.entries(files)) {
    mkdirSync(join(at, file, ".."), { recursive: true });
    writeFileSync(join(at, file), text.replaceAll("NAME", name));
  }
}
test("each of two joined projects reads its own folder, also when they are built", async () => {
  const config = join(project, "sawhorse.config.ts");
  const before = readFileSync(config, "utf8");
  const places = { shop: project, cellar: join(folder, "cellar") };
  for (const [name, at] of Object.entries(places)) withSkill(name, at);
  symlinkSync(join(project, "node_modules"), join(places.cellar, "node_modules"));
  writeFileSync(
    config,
    before.replace("config({", 'config({ projects: { "/cellar": "../cellar" },'),
  );
  try {
    for (const name of Object.keys(places))
      expect(sawhorse("run", `told-${name}`, "{}").stdout).toContain(`As in the ${name}.`);
    expect(sawhorse("build").stderr).toBe("");
    const port = await freePort();
    const env = {
      PATH: process.env["PATH"],
      PORT: `${port}`,
      DATABASE_URL: `file:${folder}/joined`,
      ANTHROPIC_API_KEY: "x",
    };
    live = spawn(process.execPath, ["server.js"], {
      cwd: join(project, "dist"),
      env,
      stdio: "ignore",
    });
    await healthy(`http://localhost:${port}`);
    for (const name of Object.keys(places)) {
      const headers = { "content-type": "application/json" };
      const answer = await fetch(`http://localhost:${port}/api/actions/told-${name}`, {
        method: "POST",
        headers,
        body: "{}",
      });
      expect(await answer.json()).toMatchObject({ output: `As in the ${name}.` });
    }
  } finally {
    live?.kill("SIGKILL");
    writeFileSync(config, before);
    for (const one of ["src/skills", "src/actions", "src/tools/read.ts"])
      rmSync(join(project, one), { recursive: true });
  }
}, 40_000);

test("people sign in with nothing configured, and a role counts at once", async () => {
  mkdirSync(join(project, "src/actions"), { recursive: true });
  writeFileSync(
    join(project, "src/actions/close.ts"),
    `import { action } from "sawhorse";
export const close = action({ name: "close", roles: ["admin"], execute: (_, { who }) => who });\n`,
  );
  const { url, running } = await develop();
  try {
    const json = { "content-type": "application/json" };
    const first = await fetch(`${url}/api/actions/close`, {
      method: "POST",
      headers: json,
      body: "{}",
    });
    expect(JSON.stringify(await first.json())).toContain("admin");
    expect((await fetch(`${url}/sign-in`)).status).toBe(200);
    const ben = await signIn(url, "ben@workshop.example");
    expect((await ben("/api/actions/close", {})).status).toBe(403);
    const ana = await signIn(url, "ana@workshop.example", "admin");
    const { user } = await (await ana("/api/auth/ways")).json();
    expect(await (await ana("/api/actions/close", {})).json()).toMatchObject({
      status: "done",
      output: user.id,
    });
  } finally {
    running.kill();
    rmSync(join(project, "src/actions"), { recursive: true });
  }
}, 30_000);

test("a role is told in its inbox and by mail, which is shown in the window", async () => {
  mkdirSync(join(project, "src/actions"), { recursive: true });
  writeFileSync(
    join(project, "src/actions/call.ts"),
    `import { action, notify } from "sawhorse";
export const call = action({ name: "call", execute: () => notify({ role: "keeper" }, { title: "The gate is open", url: "/" }) });\n`,
  );
  const { url, running } = await develop();
  try {
    const ben = await signIn(url, "ben@workshop.example");
    const ana = await signIn(url, "ana@workshop.example", "keeper");
    const read = async (ask: typeof ana, path: string) => (await ask(path)).json();
    expect(await (await ben("/api/actions/call", {})).json()).toMatchObject({ status: "done" });
    const shown = async () =>
      String((await read(ben, "/_dev/all")).mails).includes("The gate is open");
    for (let i = 0; i < 100 && !(await shown()); i++) await new Promise((go) => setTimeout(go, 50));
    expect(await shown()).toBe(true);
    expect(await read(ana, "/api/models/notification")).toMatchObject([
      { title: "The gate is open" },
    ]);
    expect(await read(ben, "/api/models/notification")).toEqual([]);
    expect(await (await fetch(`${url}/api/messages/worker.js`)).text()).toContain("push");
  } finally {
    running.kill();
    rmSync(join(project, "src/actions"), { recursive: true });
  }
}, 30_000);

test("an agent with a channel says what brings it", () => {
  const file = join(project, "src/agents/clerk.ts");
  writeFileSync(
    file,
    `import { agent } from "sawhorse";\nexport const clerk = agent({ name: "clerk", channels: ["slack"] });\n`,
  );
  const { stdout } = sawhorse("doctor", "--json");
  const { stderr, status } = sawhorse("build");
  rmSync(file);
  for (const said of [stdout, stderr])
    expect(said).toContain(
      "Nothing brings slack yet, where an agent listens. Run: pnpm add @sdk-e/sawhorse-chats",
    );
  expect(status).toBe(1);
}, 20_000);

const BED = (fields: string) => `import { field, model } from "sawhorse";
export const bed = model({ name: "bed", read: "everybody", fields: { ${fields} } });\n`;
const PLANT = `import { field, model } from "sawhorse";
import { bed } from "./bed.ts";
export const plant = model({ name: "plant", read: "everybody", fields: { name: field.text(), bed: field.link(bed) } });
`;
const GROW = `import { action, z } from "sawhorse";
import { bed } from "../models/bed.ts";
import { plant } from "../models/plant.ts";
export const grow = action({ name: "grow", inputSchema: z.object({}),
  execute: async () => plant.create({ name: "Mint", bed: (await bed.create({ name: "North" })).id }) });\n`;
const BEDS = `import { useList } from "sawhorse/react";
import { bed } from "../models/bed.ts";
import { plant } from "../models/plant.ts";
export default () => <p>{useList(bed, { with: { plants: plant } }).rows.map((one) => one.name + " has " + one.plants[0]?.name)}</p>;\n`;

test("what belongs together arrives together on a page", async () => {
  const files = {
    "models/bed.ts": BED("name: field.text()"),
    "models/plant.ts": PLANT,
    "actions/grow.ts": GROW,
    "pages/beds.tsx": BEDS,
  };
  for (const [file, text] of Object.entries(files)) {
    mkdirSync(join(project, "src", file, ".."), { recursive: true });
    writeFileSync(join(project, "src", file), text);
  }
  const { url, running } = await develop();
  try {
    const ask = await signIn(url, "ana@garden.example");
    expect((await ask("/api/actions/grow", {})).ok).toBe(true);
    await expect.poll(async () => (await fetch(`${url}/beds`)).text()).toContain("North has Mint");
  } finally {
    running.kill();
    for (const file of Object.keys(files)) rmSync(join(project, "src", file));
  }
}, 30_000);

/** What a built project says when it doesn't start. */
const start = (keys: object) =>
  spawnSync(process.execPath, ["server.js"], {
    cwd: join(project, "dist"),
    env: { PATH: process.env["PATH"], DATABASE_URL: postgres.url, ...keys },
    encoding: "utf8",
    timeout: 5000,
  });

/** A package as somebody else would publish it. */
const ADD_ON = {
  "package.json": `{ "name": "@you/map", "type": "module", "peerDependencies": { "sawhorse": "*" }, "exports": { ".": { "browser": "./browser.js", "default": "./index.js" }, "./react": "./react.js", "./page": "./page.js", "./quiet": "./quiet.js" } }`,
  "index.js": `import { model, field, tool, z } from "sawhorse";
export const mapField = () => z.string().meta({ kind: "map" });
let ready = 0;
export const place = model({ name: "map-place", fields: { name: field.text(), where: mapField() }, read: "everybody" });
export const map = () => ({
  name: "map", maxSize: 3_000_000, settings: ["MAP_KEY"], react: "@you/map/react", pages: { "/map/:place": "@you/map/page" },
  begin: ({ things, shown, url, pages }) => ({
    things: [
      place,
      tool({ name: "map-find", description: "Finds an address", execute: () => "4,5" }),
    ],
    answer: async (request, whoAsks) => {
      const path = new URL(request.url).pathname;
      const { who } = await whoAsks();
      if (path === "/api/calls") return; // only looked at
      return Response.json({
        url, method: request.method, path, who,
        size: (await request.arrayBuffer()).byteLength, things: things().map(({ name }) => name), ready,
        place: things().filter(({ name }) => name === "map-place").map(shown)[0], pages: pages(),
      });
    },
    serves: ["/maps.txt", "/api/calls"],
    ready: async () => { ready += 1; },
  }),
});\n`,
  "browser.js": `export const place = { kind: "model", name: "map-place", title: "Seen in a browser", fields: [] };\n`,
  "page.js": `export default ({ params }) => "the page of " + params.place;\n`,
  // An add-on may only want to be on every page, and bring no field.
  "quiet.js": `globalThis.document?.addEventListener("error", () => {});\n`,
  "react.js": `export const fields = { map: { form: () => "drawn by the add-on", show: () => "a place" } };\n`,
};

/** Each visitor gets the page in the language of their browser. */
async function speaks(url: string): Promise<void> {
  const page = async (headers: Record<string, string>) =>
    /<html[^>]*>/.exec(await (await fetch(`${url}/`, { headers })).text())?.[0];
  expect(await page({ "accept-language": "ar-EG,fr;q=0.5" })).toBe('<html lang="ar" dir="rtl">');
  expect(await page({ "accept-language": "de,fr;q=0.5" })).toBe('<html lang="fr" dir="ltr">');
  expect(await page({ "accept-language": "ar", cookie: "language=fr" })).toContain('"fr"');
  expect(await page({ "accept-language": "xx" })).toContain('"en"');
  const dark = await fetch(`${url}/`, { headers: { cookie: "shade=dark" } });
  const inDark = await dark.text();
  expect(inDark).toMatch(
    /<html lang="en" dir="ltr" style="[^"]*--lightningcss-dark:initial;color-scheme:dark">/,
  );
  expect(inDark).toContain("{color-scheme:dark}");
  expect(await page({ cookie: 'shade="><b>' })).toBe('<html lang="en" dir="ltr">');
}
/** An add-on also answers outside of /api, lets the project answer where it gives nothing, and knows the pages of the project, not its own. */
async function serves(url: string): Promise<void> {
  expect(await (await fetch(`${url}/maps.txt`)).json()).toMatchObject({
    path: "/maps.txt",
    pages: ["/", "/terms"].map((path) => ({ path, languages: ["en", "fr", "ar"] })),
  });
  const passed = await fetch(`${url}/api/calls`);
  expect(await passed.json()).toEqual([]);
  expect(passed.headers.getSetCookie()).toHaveLength(1);
}
/** Nobody sends more than an add-on takes, and only the pages named in `frames` stand in other sites. */
async function isSafe(url: string): Promise<void> {
  // It says no to the length alone, before anything of it has come.
  const sends = (to: string, size: number) =>
    new Promise((go, no) => {
      const headers = { "content-length": size };
      const asked = request(`${url}/api/${to}`, { method: "POST", headers }, ({ statusCode }) => {
        go(statusCode);
        asked.destroy();
      });
      asked.on("error", no).flushHeaders();
    });
  expect([await sends("map", 3_000_001), await sends("messages/x", 1_000_001)]).toEqual([413, 413]);
  const told = async (path: string) => (await fetch(url + path)).headers;
  const first = await told("/");
  expect(first.get("x-content-type-options")).toBe("nosniff");
  expect(first.get("referrer-policy")).toBe("strict-origin-when-cross-origin");
  const frames = ["/", "/mapped", "/map/berlin", "/fr/map/berlin", "/api/calls"];
  expect(
    await Promise.all(frames.map(async (path) => (await told(path)).get("x-frame-options"))),
  ).toEqual(["SAMEORIGIN", "SAMEORIGIN", null, null, "SAMEORIGIN"]);
}
/** A text is a page, without a line of code. */
async function reads(url: string): Promise<void> {
  const page = await (await fetch(`${url}/terms`)).text();
  expect(page).toContain("<title>Our terms</title>");
  expect(page).toContain('content="What we promise"');
  expect(page).toContain('<h2 id="who-we-are">Who we are</h2>');
}
const TERMS =
  "---\ntitle: Our terms\ndescription: What we promise\n---\n\n## Who we are\n\nA shop.\n";
const FRAME = `import { place } from "@you/map";
export default ({ children }) => <b title={place.title}>{children}</b>;\n`;
/** The pages that stay inside the project's frame. The frame has no address of its own. */
async function framed(url: string): Promise<string[]> {
  expect((await fetch(`${url}/layout`)).status).toBe(404);
  const script = await (await fetch(`${url}/@id/__x00__virtual:sawhorse/client`)).text();
  return [...script.matchAll(/path: "([^"]+)", load: [^{}]*at: ""/g)].map(([, path]) => path!);
}

test("an add-on brings models, tools, an address and a kind of field", async () => {
  writeFileSync(
    join(project, "sawhorse.config.ts"),
    `import { config } from "sawhorse";\nimport { map } from "@you/map";
export default config({ model: "anthropic/claude-sonnet-5-6", addOns: [map(), { name: "quiet", react: "@you/map/quiet", begin: async () => ({}) }], frames: ["/map"], languages: ["en", "fr", "ar"], timeZone: process.env["TOWN"] === "none" ? undefined : "Asia/Tokyo" });\n`,
  );
  expect(sawhorse("list").stderr).toBe(
    "  ✗ @you/map is missing. sawhorse.config.ts uses it. Run: pnpm add @you/map\n",
  );
  const at = join(project, "node_modules/@you/map");
  mkdirSync(at, { recursive: true });
  for (const [file, text] of Object.entries(ADD_ON)) writeFileSync(join(at, file), text);
  writeFileSync(join(project, "src/pages/layout.tsx"), FRAME);
  writeFileSync(join(project, "src/pages/terms.md"), TERMS);
  const { url, running } = await develop();
  try {
    const asked = await fetch(`${url}/api/map/tile`, {
      method: "PATCH",
      body: new Uint8Array(3_000_000),
    });
    expect(asked.headers.get("set-cookie")).toContain("guest=");
    const said = await asked.json();
    expect(said).toMatchObject({
      url,
      method: "PATCH",
      path: "/api/map/tile",
      size: 3_000_000,
      who: expect.stringMatching(/^guest:/),
    });
    expect(said.things).toEqual(expect.arrayContaining(["helper", "map-find", "map-place"]));
    expect(said.place).toMatchObject({
      title: "Map place",
      fields: [{ name: "name" }, { type: "map" }],
    });
    expect((await fetch(`${url}/map/berlin`)).status).toBe(200);
    expect((await framed(url)).toSorted()).toEqual(["/", "/terms"]);
    expect(await (await fetch(`${url}/api/models/map-place`)).json()).toEqual([]);
    const again = async () => (await fetch(`${url}/api/map`)).json();
    const { ready } = await again();
    writeFileSync(join(project, "src/tools/other.ts"), OTHER);
    for (let i = 0; i < 100 && (await again()).ready === ready; i++)
      await new Promise((go) => setTimeout(go, 50));
    expect((await again()).things).toContain("other");
    await Promise.all([speaks(url), reads(url), isSafe(url), serves(url)]);
  } finally {
    running.kill();
    rmSync(join(project, "src/tools/other.ts"), { force: true });
  }
}, 30_000);

/** What is said when a project begins, after something else was there. */
const begun = (before: string) =>
  spawnSync(process.execPath, ["--input-type=module", "-e", `${before}await import("sawhorse")`], {
    cwd: project,
    encoding: "utf8",
  }).stderr;

const POT = `import { field, model } from "sawhorse";
export const pot = model({ name: "pot", read: "everybody", fields: { name: field.text(), kind: field.choice("herb", "tree"), photos: field.list(field.image()).optional() } });
`;
const WATER = `import { asProject, job } from "sawhorse";
import { pot } from "../models/pot.ts";
export const water = job({ name: "water", schedule: "every day at 8:00", execute: () => asProject(() => pot.create({ name: new Date().toISOString().slice(0, 10), kind: "tree" })) });
`;
const SEED = `import { person, sample } from "sawhorse/test";
import { pot } from "./models/pot.ts";
export default async () => { const ana = await person("ana@workshop.example"); await ana.run(() => sample(pot, 5)); };
`;
const TESTS = `import { expect, test } from "vitest";
import { fake, mails, person, sample, travel } from "sawhorse/test";
import { helper } from "../src/agents/helper.ts";
import { pot } from "../src/models/pot.ts";
test("what a person does", async () => {
  const ana = await person("ana@workshop.example");
  const bo = await person("bo@workshop.example");
  const made = await ana.run(() => sample(pot, 3));
  expect(made.map(({ kind }) => kind)).toEqual(["herb", "tree", "herb"]);
  await expect(bo.run(() => pot.remove(made[0]!.id))).rejects.toThrow();
  const model = fake(helper, [{ tool: "rollDice", input: { count: 2 } }, "Seven."]);
  expect((await bo.run(helper, { message: "Roll" })).text).toBe("Seven.");
  expect(model.calls).toHaveLength(2);
  await travel("3 days");
  expect(await bo.run(() => pot.count({ kind: "tree" }))).toBe(2);
  expect(mails()).toEqual([]);
  for (let i = 0; i < 24; i++) await person(\`many\${i}@workshop.example\`);
});
`;
const EVALS = `import { evaluate } from "sawhorse/test";
import { helper } from "../agents/helper.ts";
export default evaluate({ agent: helper, cases: [{ say: "Roll 2 dice", uses: ["rollDice"], judge: "Is polite" }, { say: "Hello", uses: ["rollDice"] }] });
`;
const SHELF = `import { field, model } from "sawhorse";
export const shelf = model({ name: "shelf", fields: { name: field.text() } });\n`;
const DOES = `import { shelf } from "../models/shelf.ts";
export const { change: changeShelf, remove: removeShelf } = shelf.tools;\n`;
const JAR = `import { field, model } from "sawhorse";\nimport { shelf } from "./shelf.ts";
export const jar = model({ name: "jar", fields: { on: field.link(shelf) } });
export const label = model({ name: "label", fields: { on: field.link(shelf).optional() } });\n`;
const STYLED = `import type { ReactNode } from "react";\nimport "../frame.css";
export default ({ children }: { children: ReactNode }) => <main>{children}</main>;\n`;
const DAY = `import { formatDate } from "sawhorse/helpers";\nimport "../day.css";
export default () => <p>{formatDate("2026-12-03", "short")}</p>;\n`;
test("in development a page comes with its styles, and its dates as where the reader lives", async () => {
  const files = {
    "src/pages/layout.tsx": STYLED,
    "src/pages/day.tsx": DAY,
    "src/pages/other.tsx": "export default () => <p>other</p>;",
    "src/frame.css": "main { color: teal }",
    "src/models/shelf.ts": SHELF,
    "src/models/jar.ts": JAR,
    "src/actions/shelf.ts": DOES,
    "src/day.css": 'p::after { content: "</style>" }',
  };
  const layout = join(project, "src/pages/layout.tsx");
  const before = existsSync(layout) && readFileSync(layout);
  for (const one of ["models", "actions"])
    mkdirSync(join(project, "src", one), { recursive: true });
  for (const [file, text] of Object.entries(files)) writeFileSync(join(project, file), text);
  const { url, running } = await develop();
  const read = async (path: string, language: string) =>
    (await fetch(url + path, { headers: { "accept-language": language } })).text();
  try {
    const day = await read("/day", "en-GB,en;q=0.8");
    expect(day).toMatch(/<html lang="en".*<p>03\/12\/2026<\/p>.*"region":"en-GB"/s);
    expect(day.match(/<style data-vite-dev-id="[^"]*\/src\/(\w+)\.css">/g)).toHaveLength(2);
    expect(day).toMatch(/frame\.css">main \{ color: teal \}.*day\.css">[^<]*<\\\/style>/s);
    // What can't be without a shelf goes with it, and its form says so.
    const shelf = await read("/src/actions/shelf.ts", "en");
    expect(shelf).toMatch(/removeShelf = .*"along": \[\s*"Jar"\s*\]/s);
    expect(shelf.match(/"along"/g)).toHaveLength(1);
    expect(await read("/other", "de,en;q=0.5")).not.toContain("day.css");
    expect(await read("/day", "en-x<b>,en")).toContain("<p>12/3/26</p>");
  } finally {
    running.kill();
    for (const file of Object.keys(files)) rmSync(join(project, file));
    if (before) writeFileSync(layout, before);
  }
}, 60_000);

test("a project is tested, filled and looked at from the terminal, and by nobody else", async () => {
  for (const one of ["src/models", "src/jobs", "src/evals", "tests"])
    mkdirSync(join(project, one), { recursive: true });
  const files = {
    "src/models/pot.ts": POT,
    "src/jobs/water.ts": WATER,
    "src/seed.ts": SEED,
    "tests/pot.test.ts": TESTS,
    "src/evals/helper.ts": EVALS,
  };
  for (const [file, text] of Object.entries(files)) writeFileSync(join(project, file), text);
  symlinkSync(join(OURS, "node_modules/vitest"), join(project, "node_modules/vitest"));
  const tested = sawhorse("test");
  expect(tested.stdout + tested.stderr).toMatch(/1 passed/);
  expect(tested.status).toBe(0);
  expect(sawhorse("eval").stderr).toContain("ANTHROPIC_API_KEY is missing");
  const tried = sawhorse("eval", "--model", "stand-in", "--times", "2");
  expect(tried.stdout).toMatch(/2 of 4 good.*\n.*Hello {2}0 of 2\n.*didn't use rollDice/);
  expect(tried.status).toBe(1);
  const { url, running } = await develop();
  try {
    expect(sawhorse("seed").stdout).toMatch(/5 {2}pot/);
    sawhorse("chat", "helper", "Roll 3 dice");
    // Dice fall otherwise each time, so the same ones were never rolled again.
    const [, then, now] = sawhorse("replay", "--model", "stand-in").stdout.split(
      / {2}(?:then|now)\n/,
    );
    expect(then).toMatch(/rollDice {"count":3}\n.*\d/);
    expect(now!.trim()).toBe(then!.trim());
    expect(sawhorse("console", "n = 2; n * (await pot.count())").stdout).toBe("10\n");
    expect(sawhorse("console", "pot.create({ name: 'x', kind: 'y' })").status).toBe(1);
    const config = join(project, "sawhorse.config.ts");
    const open = readFileSync(config, "utf8");
    writeFileSync(config, open.replace("config({", "config({ auth: { guests: false },"));
    await expect.poll(async () => (await fetch(`${url}/api/calls`)).status).toBe(401);
    expect(sawhorse("console", "1 + 1").stdout).toBe("2\n");
    writeFileSync(config, open);
    const headers = { "content-type": "application/json", origin: url, cookie: "guest=somebody" };
    const line = { method: "POST", headers, body: '{"line":"1"}' };
    expect((await fetch(`${url}/_dev/workshop/console`, line)).status).toBe(403);
  } finally {
    running.kill();
    for (const file of Object.keys(files)) rmSync(join(project, file));
    rmSync(join(project, "src/jobs"), { recursive: true });
  }
}, 60_000);

test("a second copy of the framework in a project says so", () => {
  expect(begun("")).toBe("");
  expect(begun('globalThis.sawhorse = new Set(["file:///other"]);')).toContain(
    "Two copies of sawhorse are at work: file:///other and file://",
  );
});

const PICTURE = `import { field, model } from "sawhorse";
export const picture = model({ name: "picture", fields: { photo: field.image() }, read: "everybody", write: "own" });
`;
const SHOW = `import { action } from "sawhorse";
import { picture } from "../models/picture.ts";
export const show = action({ name: "show", description: "Shows a picture", inputSchema: picture.pick("photo"), execute: picture.create });
`;
const PIXEL = Buffer.from("R0lGODlhAQABAAAAACwAAAAAAQABAAA=", "base64");

test("a file is its owner's alone, until a record that others may read has it", async () => {
  for (const kind of ["models", "actions"])
    mkdirSync(join(project, "src", kind), { recursive: true });
  writeFileSync(join(project, "src/models/picture.ts"), PICTURE);
  writeFileSync(join(project, "src/actions/show.ts"), SHOW);
  expect(sawhorse("doctor").stdout).toContain('The files of the model "picture" have no place yet');
  const { url, running } = await develop();
  try {
    const headers = {
      "tus-resumable": "1.0.0",
      "upload-length": String(PIXEL.length),
      "upload-metadata": `filename ${btoa("a.gif")}`,
      "content-type": "application/offset+octet-stream",
    };
    const sent = await fetch(`${url}/api/files`, { method: "POST", headers, body: PIXEL });
    const cookie = sent.headers.getSetCookie().join().split(";")[0]!;
    const at = new URL(sent.headers.get("location")!, `${url}/api/files`);
    const others = () => fetch(at);
    expect([sent.status, (await others()).status]).toEqual([201, 404]);
    expect((await fetch(at, { headers: { cookie } })).headers.get("content-type")).toBe(
      "image/gif",
    );
    const body = JSON.stringify({ photo: at.pathname.split("/").at(-1) });
    const made = { method: "POST", headers: { cookie, "content-type": "application/json" }, body };
    expect((await fetch(`${url}/api/actions/show`, made)).status).toBe(200);
    expect(Buffer.from(await (await others()).arrayBuffer())).toEqual(PIXEL);
  } finally {
    running.kill();
    for (const file of ["models/picture.ts", "actions/show.ts"]) rmSync(join(project, "src", file));
  }
}, 30_000);

/** Waits until it is up. */
async function healthy(url: string) {
  const well = () =>
    fetch(`${url}/healthz`).then(
      ({ ok }) => ok,
      () => false,
    );
  for (let i = 0; i < 500 && !(await well()); i++) await new Promise((go) => setTimeout(go, 10));
}

function inFrench() {
  mkdirSync(join(project, "src/words"), { recursive: true });
  writeFileSync(join(project, "src/words/en.ts"), `export default { hello: "Hello", end: "." };`);
  writeFileSync(join(project, "src/words/fr.ts"), `export default { hello: "Bonjour" };`);
  writeFileSync(
    join(project, "src/words/fr.json"),
    `{ "Send me a code": "Un code", "Say how many.": "Dites combien.", "It is {0} too late.": "{0} trop tard." }`,
  );
  writeFileSync(join(project, "src/pages/hello.tsx"), `import "../hello.css";\n${HELLO}`);
  writeFileSync(join(project, "src/pages/clock.tsx"), CLOCK);
  writeFileSync(join(project, "src/hello.css"), ".hello { color: teal }");
}
const CLOCK = `import { formatTime } from "sawhorse/helpers";
export default () => <p>{formatTime("2026-12-31T20:30:00Z", { language: "de" })}</p>;\n`;
const HELLO = `import { useSearchParams, useWords } from "sawhorse/react";\nimport words from "../words/en.ts";
export default () => { const say = useWords(words); const to = useSearchParams().get("to") ?? ""; return <a href="/sign-in">{say.hello + to + say.end}</a>; };\n`;
/** Files that are served as they are. */
function withFiles(): void {
  mkdirSync(join(project, "public"), { recursive: true });
  writeFileSync(join(project, "public/opening höurs.txt"), "nine");
  writeFileSync(join(project, "public/notes.md"), "# Notes");
}
/** A record that is gone, and what a folder says of addresses without a page. */
function withNothing(): void {
  writeFileSync(join(project, "src/pages/gone.tsx"), GONE);
  mkdirSync(join(project, "src/pages/deep"));
  const down = GONE.replace(" />", ' title="Nothing down here" />');
  writeFileSync(join(project, "src/pages/deep/not-found.tsx"), down);
}
const GONE = `import { NotFound } from "sawhorse/react";\nexport default () => <NotFound />;\n`;
/** What a program holds, in MB. */
const memory = (pid: number) =>
  Number(/VmRSS:\s+(\d+)/.exec(readFileSync(`/proc/${pid}/status`, "utf8"))?.[1]) / 1000;

/** What an action refuses is said in the language of whoever asks. */
async function refusesInFrench(url: string) {
  const ask = async (name: string, input: object, language: Record<string, string>) => {
    const headers = { "content-type": "application/json", ...language };
    const sent = { method: "POST", headers, body: JSON.stringify(input) };
    return (await (await fetch(`${url}/api/actions/${name}`, sent)).json()).error.message;
  };
  const page = { "x-language": "fr" };
  expect(await ask("order", {}, page)).toBe("order: n: Dites combien.");
  expect(await ask("order", {}, {})).toBe("order: n: Say how many.");
  expect(await ask("order", { n: 1 }, { "accept-language": "fr-FR,en" })).toBe("2 h trop tard.");
  expect(await ask("guess", {}, page)).toBe("Pas plus de 2 par heure. Réessayez plus tard.");
}

/** Who has no script gets the words too, and hears when there is nothing. */
async function arrivesWhole(url: string) {
  const read = async (path: string, accept = "*/*") => {
    const page = await fetch(url + path, { headers: { accept } });
    return `${page.status} ${await page.text()}`;
  };
  expect(await read("/")).toMatch(
    /^200 .*<title>shop<\/title>.*<script type="module" [^>]*onerror=/s,
  );
  expect(await read("/sign-in")).toMatch(/^200 .*<title>Sign in<\/title>.*isn&#x27;t set up/s);
  expect(await read("/map/rome")).toContain('<div id="root">the page of rome</div>');
  expect(await read("/gone")).toMatch(/^404 .*<title>There is nothing at this address/s);
  expect(await read("/hello")).toContain('<a href="/sign-in">Hello.</a>');
  // Its styles come with it, and with no other page.
  const teal = globSync("assets/*.css", { cwd: join(project, "dist/public") }).find((file) =>
    readFileSync(join(project, "dist/public", file), "utf8").includes(".hello"),
  )!;
  expect(await read("/hello")).toContain(`<link rel="stylesheet" href="/${teal}"`);
  expect(await read("/map/rome")).not.toContain(teal);
  expect(await read("/hello?to=%20Ada")).toContain('<a href="/sign-in">Hello Ada.</a>');
  // Before the browser says where it stands, and for whoever has none: the clock of the project.
  expect(await read("/clock")).toMatch(/<p>05:30<\/p>.*"zone":"Asia\/Tokyo"/s);
  const french = await read("/fr/hello");
  expect(french).toMatch(/^200 .*<html lang="fr".*hreflang="en" href="[^"]*\/en\/hello"/s);
  expect(french).toContain('<a href="/fr/sign-in">Bonjour.</a>');
  expect(await read("/fr/sign-in")).toContain("<title>Se connecter</title>");
  expect(await read("/no/page")).toBe("404 There is nothing at this address.");
  // A person gets a page, and in a folder the one that was written for it.
  expect(await read("/no/page", "text/html")).toMatch(/^404 .*<title>There is nothing at/s);
  expect(await read("/deep/down/there", "text/html")).toMatch(/^404 .*<title>Nothing down here/s);
  for (const path of ["/_dev", "/_dev/all", "/_dev/models/picture"])
    expect(await read(path)).toMatch(/^404/);
}

/** Its add-on answers, and only files of `public` are given. */
async function answersLive(url: string, script: string) {
  const map = await fetch(`${url}/api/map/tile`, { method: "PUT", body: "abc" });
  expect(await map.json()).toMatchObject({ method: "PUT", size: 3, ready: 1 });
  const { headers } = await fetch(url + script);
  // A page names its own scripts, so that none has to wait for another.
  const page = await fetch(url, { headers: { accept: "text/html" } });
  expect(await page.text()).toMatch(/of \["\/assets\/.*"\]\)document.*modulepreload/);
  expect(headers.get("cache-control")).toContain("immutable");
  expect(await (await fetch(`${url}/opening%20h%C3%B6urs.txt`)).text()).toBe("nine");
  const notes = await fetch(`${url}/notes.md`);
  expect(notes.headers.get("content-type")).toBe("text/markdown; charset=utf-8");
  const call = { method: "POST", headers: { "content-type": "application/json" }, body: "{}" };
  const there = await fetch(`${url}/api/actions/clock`, call);
  expect(await there.text()).toContain("2027-01-01");
  const burst = await fetch(`${url}/api/actions/burst`, call);
  expect(burst.status).toBe(500);
  expect(await burst.text()).toMatch(/^(?!.*inner words).*Something went wrong/);
  expect((await fetch(`${url}/%2e%2e%2fserver.js`)).status).toBe(404);
}

const CALLS = `import { action, SawhorseError, z } from "sawhorse";
import { localDate } from "sawhorse/helpers";
export const guess = action({ name: "guess", description: "Tries a code", limit: "2 per hour", inputSchema: z.object({}), execute: () => ({}) });
export const burst = action({ name: "burst", execute: () => { throw new Error("inner words"); } });
export const order = action({ name: "order", inputSchema: z.object({ n: z.number("Say how many.") }), execute: () => { throw new SawhorseError("conflict", "It is 2 h too late."); } });
export const clock = action({ name: "clock", execute: () => localDate("2026-12-31T20:30:00Z") });
`;
/** Starts what was built, as a server does. */
async function goesLive(more: Record<string, string> = {}) {
  const port = await freePort();
  const env = {
    PATH: process.env["PATH"],
    PORT: String(port),
    DATABASE_URL: postgres.url,
    ANTHROPIC_API_KEY: "x",
    MAP_KEY: "x",
    ...more,
  };
  const cwd = join(project, "dist");
  const program = spawn(process.execPath, ["server.js"], { cwd, env, stdio: "ignore" });
  const url = `http://localhost:${port}`;
  await healthy(url);
  return { program, url };
}
/** Three at once, where two may. */
async function guessesAt(url: string): Promise<number[]> {
  const guesses = [1, 2, 3].map(async () => {
    const headers = { "content-type": "application/json" };
    const all = { method: "POST", headers, body: "{}" };
    return (await fetch(`${url}/api/actions/guess`, all)).status;
  });
  return (await Promise.all(guesses)).toSorted();
}
/** The maps of the scripts hold the code as somebody wrote it. They stand beside the program, and no address leads there. */
async function keepsItsMaps(url: string, script: string): Promise<void> {
  const map = `${basename(script)}.map`;
  const { sources } = JSON.parse(readFileSync(join(project, "dist/maps", map), "utf8"));
  expect(sources.length).toBeGreaterThan(0);
  expect(globSync("**/*.map", { cwd: join(project, "dist/public") })).toEqual([]);
  expect(readsOf("dist/public/assets/*.js")).not.toContain("sourceMappingURL");
  const within = ["/assets/", "/maps/", "/dist/maps/", "/../maps/", "/assets/../../maps/"];
  const hidden = ["/%2e%2e/maps/", "/assets/..%2f..%2fmaps/", "/..%5cmaps/", "//maps/"];
  for (const at of [...within, ...hidden]) {
    // `fetch` takes the two points out of an address before it asks.
    const [status, text] = await new Promise<[number, string]>((tell, fail) => {
      const { port } = new URL(url);
      const asked = request({ host: "localhost", port, path: at + map }, async (answer) =>
        tell([answer.statusCode!, (await answer.toArray()).join("")]),
      );
      asked.on("error", fail).end();
    });
    expect([at, status >= 400, text.includes("mappings")]).toEqual([at, true, false]);
  }
}
test("built, it starts fast, rests small, and the browser gets nothing of the server", async () => {
  writeFileSync(join(project, ".env"), "ANTHROPIC_API_KEY=not-a-real-key-at-all\n");
  mkdirSync(join(project, "src/actions"), { recursive: true });
  writeFileSync(join(project, "src/actions/guess.ts"), CALLS);
  withNothing();
  inFrench();
  withFiles();
  expect(sawhorse("build").stderr).toBe("");
  const scripts = globSync(join(project, "dist/public/assets/*.js"));
  expect(kilobytes(globSync(join(project, "dist/server*.js")))).toBeLessThan(LIMITS.server);
  expect(kilobytes(scripts)).toBeLessThan(LIMITS.page);
  const texts = readsOf("dist/public/assets/*.js");
  expect(/randomInt|You are helpful|Finds an address|_dev/.test(texts)).toBe(false);
  expect(texts).toMatch(/^(?=.*drawn by the add-on)(?=.*the page of)(?=.*Seen in a browser)/s);

  const began = performance.now();
  const { program, url } = await goesLive();
  live = program;
  expect(performance.now() - began).toBeLessThan(LIMITS.startsIn);
  expect(await guessesAt(url)).toEqual([200, 200, 429]);
  await new Promise((go) => setTimeout(go, 3000));
  expect(memory(live.pid!)).toBeLessThan(LIMITS.inZone);
  await arrivesWhole(url);
  await refusesInFrench(url);
  expect(memory(live.pid!)).toBeLessThan(LIMITS.draws);
  await keepsItsMaps(url, scripts[0]!);
  await answersLive(url, scripts[0]!.split("/public")[1]!);
}, 40_000);

test("without a zone of its own it rests smaller", async () => {
  const { program, url } = await goesLive({ TOWN: "none" });
  try {
    expect(await guessesAt(url)).toEqual([429, 429, 429]);
    await new Promise((go) => setTimeout(go, 3000));
    expect(memory(program.pid!)).toBeLessThan(LIMITS.rests);
  } finally {
    program.kill();
  }
}, 20_000);

test("nothing for developing is in a built server", () => {
  expect(readsOf("dist/server*.js")).not.toMatch(/_dev\/workshop|free-code/);
});

test("live without a key it doesn't start, and says why in one line", () => {
  const { stderr, status } = start({ MAP_KEY: "x" });
  expect(status).toBe(1);
  expect(stderr).toBe(
    '✗ ANTHROPIC_API_KEY is missing. The agent "helper" needs it. Put it in .env.\n',
  );
  expect(start({ ANTHROPIC_API_KEY: "x" }).stderr).toBe(
    "✗ MAP_KEY is missing. The add-on map needs it. Put it in .env.\n",
  );
  const DATABASE_URL = "postgres://localhost:1/shop";
  expect(start({ ANTHROPIC_API_KEY: "x", MAP_KEY: "x", DATABASE_URL }).stderr).toMatch(
    /^✗ The database doesn't let us in: .*ECONNREFUSED.*DATABASE_URL says where it is\.\n$/,
  );
  expect(start({ ANTHROPIC_API_KEY: "x", MAP_KEY: "x", ONLY: "jobs" }).stderr).toContain(
    "✗ ONLY is pages or work, not jobs.",
  );
});

/** What a program said, when it went wrong. */
type How = { cwd: string; env?: NodeJS.ProcessEnv };
const heard = (how: How, ...args: string[]) =>
  new Promise<{ went: boolean; said: string }>((go) => {
    const running = spawn(process.execPath, args, how);
    let said = "";
    for (const line of [running.stdout, running.stderr]) line.on("data", (text) => (said += text));
    running.on("close", (code) => go({ went: code === 0, said }));
  });
const complaint = async (how: How, ...args: string[]) => {
  const { went, said } = await heard(how, ...args);
  return went ? "" : said;
};

/** A package that reads a file of another one, so it can't become a part of the server's file. */
function aDrawing(modules: string) {
  const files = {
    "drawing/package.json": `{ "main": "index.cjs", "dependencies": { "ink": "1" } }`,
    "drawing/index.cjs": `const at = require.resolve("ink/ink.txt");
exports.read = () => require("node:fs").readFileSync(at, "utf8");`,
    "ink/package.json": "{}",
    "ink/ink.txt": "ink",
  };
  for (const [file, text] of Object.entries(files)) {
    mkdirSync(dirname(join(modules, file)), { recursive: true });
    writeFileSync(join(modules, file), text);
  }
}

/** It works, and every browser gets the whole server part. The build says so, and which file it is. */
function aPageThatTakesTheServer(root: string) {
  const files = {
    "parts/shape.ts": `import { z } from "sawhorse";\nexport const shape = z.object({ a: z.string() });\n`,
    "pages/shape.tsx": `import { shape } from "../parts/shape.ts";
export default () => <p>{String(shape.safeParse({}).success)}</p>;\n`,
  };
  mkdirSync(join(root, "src/parts"), { recursive: true });
  for (const [file, text] of Object.entries(files)) writeFileSync(join(root, "src", file), text);
}

function anAddOn(modules: string) {
  // An add-on stands above us, so its own tests try it. Here is only what a project says of it.
  const accounts = join(modules, "@sdk-e/sawhorse-accounts/index");
  writeFileSync(
    `${accounts}.js`,
    `import { read } from "drawing"; export const accounts = () => ({ name: "accounts", begin: () => ({}), read });`,
  );
  writeFileSync(
    `${accounts}.d.ts`,
    `export declare const accounts: () => import("sawhorse").AddOn;`,
  );
  writeFileSync(
    join(accounts, "../package.json"),
    `{ "type": "module", "sawhorse": { "whole": ["drawing"], "beside": ["hand.js"], "system": ["fonts-inter"] } }`,
  );
  writeFileSync(join(accounts, "../hand.js"), `import "drawing";`);
  aDrawing(modules);
}

/** A build writes the colors for light and dark with a name for each, and the theme gives those two their values. */
function shadesIn(built: string): string[] {
  const styles = globSync("**/*.css", { cwd: built }).map((one) =>
    readFileSync(join(built, one), "utf8"),
  );
  const names = styles.join("").matchAll(/--lightningcss-([a-z]+)/g);
  return [...new Set([...names].map(([, name]) => name!))].toSorted();
}

test.concurrent.each(Object.keys(TEMPLATES))(
  "a new %s is sound, its tests pass and it can be built",
  async (template) => {
    const cli = join(OURS, "dist/cli.js");
    const at = join(folder, template);
    const made = ["new", template, "--template", template, "--no-install"];
    expect(await complaint({ cwd: folder }, cli, ...made)).toBe("");
    const here = { cwd: at };
    for (const group of ["@ai-sdk", "@sdk-e/sawhorse-accounts", "@types"])
      mkdirSync(join(at, "node_modules", group), { recursive: true });
    anAddOn(join(at, "node_modules"));
    symlinkSync(OURS, join(at, "node_modules/sawhorse"));
    for (const name of [
      "react",
      "react-dom",
      "vitest",
      "@ai-sdk/anthropic",
      "@types/node",
      "@types/react",
    ])
      symlinkSync(join(OURS, "node_modules", name), join(at, "node_modules", name));
    const compiler = join(
      OURS,
      globSync("node_modules/.pnpm/typescript@*/node_modules/typescript/bin/tsc", {
        cwd: OURS,
      })[0]!,
    );
    const file = join(at, "sawhorse.config.ts");
    const said = readFileSync(file, "utf8");
    // With files, what makes pictures smaller goes along, and runs without the packages of the project.
    if (template === "web")
      writeFileSync(file, said.replace("config({", 'config({ files: { place: "files" },'));
    if (template === "site") aPageThatTakesTheServer(at);
    const both = [complaint(here, compiler, "-p", "."), heard(here, cli, "build")] as const;
    const [mistakes, built] = await Promise.all(both);
    expect([mistakes, built.went || built.said]).toEqual(["", true]);
    expect(built.said.includes("src/parts/shape.ts is used by a page")).toBe(template === "site");
    expect(shadesIn(join(at, "dist"))).toEqual(template === "web" ? ["dark", "light"] : []);
    const loads = ["-e", `import("sharp").then((it) => it.default.versions)`];
    if (template === "web") {
      expect(await complaint({ cwd: join(at, "dist") }, ...loads)).toBe("");
      const draws = `import("drawing").then((it) => { if (it.read() !== "ink") throw it; })`;
      expect(await complaint({ cwd: join(at, "dist") }, "-e", draws)).toBe("");
      expect(await complaint({ cwd: join(at, "dist") }, "hand.js")).toBe("");
      const image = readFileSync(join(at, "dist/Dockerfile"), "utf8");
      expect(image).toMatch(/^RUN apt-get update && .* fonts-inter && /m);
    }
    if (existsSync(join(at, "tests"))) expect(await complaint(here, cli, "test")).toBe("");
    if (existsSync(join(at, "src/seed.ts"))) expect(await complaint(here, cli, "seed")).toBe("");
  },
  60_000,
);

/** A server that is a folder here, where docker only writes down what it was told. */
function aServer() {
  const [bin, server] = [join(folder, "bin"), join(folder, "server")];
  for (const one of [bin, server]) mkdirSync(one);
  const program = (name: string, text: string) =>
    writeFileSync(join(bin, name), `#!/bin/sh\n${text}\n`, { mode: 0o755 });
  program("ssh", `echo "$*" >> ${server}/said; shift 3; cd ${server}; exec sh -c "$*"`);
  program("docker", `echo "$*" >> ${server}/done`);
  const env = { ...process.env, PATH: `${bin}:${process.env["PATH"]}` };
  const ship = (...args: string[]) =>
    complaint({ cwd: project, env }, join(OURS, "dist/cli.js"), "ship", ...args);
  return { server, ship };
}

test("it goes to a server with everything it needs, and says first what is missing", async () => {
  const { server, ship } = aServer();
  rmSync(join(project, ".env.live"), { force: true });
  expect(await ship()).toContain("Say where to: sawhorse ship root@203.0.113.7 shop.example");
  expect(await ship("me@there", "shop.example")).toMatch(
    /_KEY is missing\.\s+.*needs it\. Put it in \.env\.live\./,
  );
  expect(existsSync(join(server, "said"))).toBe(false);
  expect(readFileSync(join(project, ".gitignore"), "utf8").match(/^\.env\.live$/gm)).toHaveLength(
    1,
  );

  const people = createHttp((_, answer) => answer.end("{}"));
  const port = await new Promise<number>((go) =>
    people.listen(0, () => go((people.address() as { port: number }).port)),
  );
  const settings = `SERVER=me@there\nAPP_URL=http://localhost:${port}\nMAP_KEY='a$b'\nANTHROPIC_API_KEY=very-secret\n`;
  writeFileSync(join(project, ".env.live"), settings);
  const wishes = "services: { shop: { mem_limit: 1g } }\n";
  writeFileSync(join(project, "compose.override.yaml"), wishes);
  expect(await ship()).toBe("");
  rmSync(join(project, "compose.override.yaml"));
  people.close();
  const there = join(server, "sawhorse/shop");
  expect(readFileSync(join(there, "compose.override.yaml"), "utf8")).toBe(wishes);
  const { services } = JSON.parse(readFileSync(join(there, "compose.yaml"), "utf8"));
  expect(services.shop.environment).toMatchObject({
    MAP_KEY: "a$$b",
    DATABASE_URL: "postgres://postgres:${PASSWORD}@db/project",
  });
  expect(statSync(join(there, "compose.yaml")).mode & 0o77).toBe(0);
  expect(existsSync(join(there, "dist/server.js"))).toBe(true);
  expect(readFileSync(join(server, "sawhorse/door/sites/shop"), "utf8")).toContain("shop:3000");
  expect(readFileSync(join(server, "done"), "utf8")).toMatch(/build -q shop\n.*up -d --wait/);
  expect(readFileSync(join(server, "said"), "utf8")).not.toContain("very-secret");
}, 60_000);

const rowPage = (says: string) =>
  `import { Row } from "sawhorse/react";\nexport default () => <Row>${says}</Row>;\n`;
test("a page asks at once for what it needs, in few files, also where another project has a page at its address", () => {
  for (const name of ["front", "behind"]) {
    sawhorse("new", name, "--template", "empty", "--no-install");
    const at = join(folder, name);
    if (!existsSync(join(at, "node_modules")))
      symlinkSync(join(project, "node_modules"), join(at, "node_modules"));
    mkdirSync(join(at, "src/pages"), { recursive: true });
    for (const one of ["index", "about", "terms"])
      writeFileSync(join(at, `src/pages/${one}.tsx`), rowPage(`${one} of ${name}`));
  }
  const front = join(folder, "front");
  writeFileSync(
    join(front, "sawhorse.config.ts"),
    'import { config } from "sawhorse";\nexport default config({ projects: { "/": "../behind" } });\n',
  );
  const { status, stderr } = spawnSync(process.execPath, [join(OURS, "dist/cli.js"), "build"], {
    cwd: front,
  });
  expect([status, `${stderr}`]).toEqual([0, ""]);
  const server = readFileSync(join(front, "dist/server.js"), "utf8");
  const [list = ""] = server.split('"/":[').at(-1)!.split("]");
  const files = [...list.matchAll(/\/assets\/[\w.-]+\.js/g)].map(([file]) => file);
  const code = files.map((file) => readFileSync(join(front, "dist/public", file), "utf8")).join("");
  expect(code).toContain("index of front");
  expect(code).not.toContain("about of front");
  expect(files.length).toBeLessThan(6);
}, 30_000);

test("a project keeps the registry it was made from", () => {
  const line = "@sdk-e:registry=https://packages.example/\n";
  expect(existsSync(join(project, ".npmrc"))).toBe(false);
  writeFileSync(join(folder, ".npmrc"), line);
  sawhorse("new", "kept", "--template", "empty", "--no-install");
  rmSync(join(folder, ".npmrc"));
  expect(readFileSync(join(folder, "kept/.npmrc"), "utf8")).toBe(line);
});

test("a project of an earlier version becomes one of the newest, and reads what to change", async () => {
  const at = join(folder, "grown");
  const cli = join(OURS, "dist/cli.js");
  expect(await complaint({ cwd: folder }, cli, "new", "grown", "-t", "empty", "--no-install")).toBe(
    "",
  );
  mkdirSync(join(at, "node_modules"), { recursive: true });
  symlinkSync(OURS, join(at, "node_modules/sawhorse"));
  const manifest = join(at, "package.json");
  const now = readFileSync(manifest, "utf8");
  writeFileSync(manifest, now.replace(/(?<=sawhorse(@|": "))\d[\d.]+/, "0.40.0"));
  const forced =
    '\noverrides:\n  "@sdk-e/sawhorse-core": 0.39.1\n  "@sdk-e/sawhorse-people": 98.0.0\n  left: 1.0.0\n';
  writeFileSync(join(at, "pnpm-workspace.yaml"), forced);
  const page = 'export default () => (\n  <NumberField label="Price" currency="EUR" />\n);\n';
  writeFileSync(join(at, "src/pages/price.tsx"), page);
  const bin = join(folder, "manager");
  mkdirSync(bin);
  const answers = `case "$1$3" in viewversion) echo '"97.0.0"';; viewdependencies) echo '{"@sdk-e/sawhorse-core":"1.0.0","@sdk-e/sawhorse-people":"1.0.0"}';; esac`;
  writeFileSync(join(bin, "pnpm"), `#!/bin/sh\n${answers}\n`, { mode: 0o755 });
  const PATH = `${bin}:${process.env["PATH"]}`;
  const env = { ...process.env, PATH, npm_config_user_agent: "pnpm" };
  const { stdout, status } = spawnSync(process.execPath, [cli, "upgrade"], {
    cwd: at,
    env,
    encoding: "utf8",
  });
  expect(status).toBe(0);
  expect(stdout).toMatch(
    /sawhorse 0\.40\.0 97\.0\.0\n.*core 0\.39\.1 was forced, no longer needed/,
  );
  expect(stdout).toMatch(/in whole units.*\n {4}src\/pages\/price\.tsx:2\n/);
  expect(stdout).toMatch(/New since 0\.40\.0:\n {2}- /);
  expect(readFileSync(manifest, "utf8")).toContain('"sawhorse": "97.0.0"');
  expect(readFileSync(join(at, "pnpm-workspace.yaml"), "utf8")).toBe(
    '\noverrides:\n  "@sdk-e/sawhorse-people": 98.0.0\n  left: 1.0.0\n',
  );
}, 30_000);
