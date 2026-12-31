import { Hono } from "hono";
import { SawhorseError, type Action, type AddOn, type Model } from "sawhorse";
import { actionsOf, addCalls } from "./calls.ts";
import { addJobs, hearFaults, tellingOf } from "./jobs.ts";
import { covers, looking, type Here, type Looker, type WhoAsks } from "./looker.ts";
import { addRecords, writing } from "./records.ts";

/** What an owner may say about these pages. Nothing is needed. */
export interface AdminOptions {
  /** Who gets in: people with one of these roles. Without it: `["admin"]`. */
  roles?: readonly string[];
  /** Lets them read the whole error in somebody else's call, which may hold what is private. Each reading is written down. */
  readErrors?: boolean;
  /** What a million tokens cost, by the name of the model: `{ "some-model": { read: 3, written: 15 } }`. Without it only tokens are shown. */
  prices?: Readonly<Record<string, { read: number; written: number }>>;
  /** Of these prices: `"EUR"`. */
  currency?: string;
}
export type Asks = { Bindings: { whoAsks: WhoAsks }; Variables: { looker: Looker } };
const PAGE = "@sdk-e/sawhorse-admin/page";
const PATHS = ["/admin", "/admin/:part", "/admin/:part/:name", "/admin/:part/:name/:id"];

/** Pages at `/admin` for whoever runs the project: its records, actions, people, queue and agents. */
export const admin = ({ roles = ["admin"], ...more }: AdminOptions = {}): AddOn => ({
  name: "admin",
  pages: Object.fromEntries(PATHS.map((path) => [path, PAGE])),
  begin(here) {
    const app = new Hono<Asks>();
    // The framework turns what is thrown into an answer.
    app.onError((error) => {
      throw error;
    });
    app.use(async (c, next) => {
      // Another site can make a browser send a form here, but not JSON.
      if (c.req.method !== "GET" && !c.req.header("content-type")?.startsWith("application/json"))
        throw new SawhorseError("invalid_input", "Send JSON: content-type: application/json.");
      c.set("looker", await looking(here, c.env.whoAsks, roles));
      await next();
    });
    app.get("/api/admin/about", ({ json, var: { looker } }) =>
      json({ ...looker, ...more, ...frameOf(here), things: aboutOf(here, looker) }),
    );
    addRecords(app, here);
    addCalls(app, here, more);
    addJobs(app, here);
    return {
      things: [
        ...writing(here, roles),
        ...actionsOf(roles, more.readErrors),
        tellingOf(here, roles),
      ],
      ready: () => hearFaults(here),
      answer: (request, whoAsks) => app.fetch(request, { whoAsks }),
    };
  },
});

type Made = Partial<Model & Action & { schedule: string; page: object }>;
const MENU = ["Now", "Data", "Actions", "Jobs", "People", "Agents"].map((label, at) => ({
  label,
  href: at === 0 ? "/admin" : `/admin/${label.toLowerCase()}`,
}));
/** The menu: our pages, then those that a thing in the project brings: `page: { label, href }`. */
const frameOf = ({ name, things }: Here) => ({
  name,
  menu: [...MENU, ...things().flatMap(({ made }) => (made as Made).page ?? [])],
});
/** All there is in the project, with who may what. */
const aboutOf = ({ things, shown }: Here, looker: Looker): object[] =>
  things().map((thing) => {
    const { read, write, roles, needsApproval, schedule } = thing.made as Made;
    if (thing.kind === "model")
      return {
        ...shown(thing),
        read,
        rules: [read ?? [], write ?? []].flat(2),
        writes: covers(write, looker),
      };
    const asks = typeof needsApproval === "function" ? true : needsApproval;
    return { ...shown(thing), roles, asks, schedule };
  });
