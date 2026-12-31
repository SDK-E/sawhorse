import { SawhorseError, type Action, type Machine, type Model } from "@sdk-e/sawhorse-core";
import type { Sender } from "@sdk-e/sawhorse-core/http";
import type { AuthConfig, People } from "@sdk-e/sawhorse-people";
import { Hono } from "hono";
import { shownOf, thingOf, withoutDoubles, type Shown, type Thing } from "./find.ts";
import { unexpected } from "./errors.ts";
import { urlOf, type FullConfig } from "./project.ts";

/** What an add-on gets when it begins. */
export interface Host extends Pick<People, "emailOf" | "having"> {
  machine: Machine;
  /** What the project is called, and where it stands: `https://shop.example`. */
  name: string;
  url: string;
  /** All there is in the project now, with what add-ons brought. */
  things: () => readonly Thing[];
  /** What a page may know of one: its title and fields, never its code. */
  shown: (thing: Thing) => Shown;
  /** Only in development: call it with what would be sent, and send nothing. */
  show?: ((what: string) => void) | undefined;
}
/** What an add-on gives back. */
export interface Addition {
  /** Models, actions, tools, jobs and so on, as they would lie in the folders. */
  things?: readonly (Action | Model)[];
  /** Answers `/api/<name>` and all below it, before anything asks for a cookie or for JSON. `whoAsks` says who it is. */
  answer?: (request: Request, whoAsks: () => Promise<Sender>) => Promise<Response> | Response;
  /** Once the tables are made. */
  ready?: () => Promise<unknown>;
}
/** A package that adds to a project. It stands in `addOns` of the configuration. */
export interface AddOn {
  name: string;
  /** Settings it can't go live without: `["MAP_KEY"]`. */
  settings?: readonly string[];
  /** Where people write to the agents through it: `["slack"]`. It brings a way with the name of each. */
  channels?: readonly string[];
  /** Its module for pages: `"@you/map/react"`. What it exports as `fields` draws kinds of field. */
  react?: string;
  /** Addresses, and the module that draws each: `{ "/map/:place": "@you/map/page" }`. A page of the project at the same address comes first. */
  pages?: Readonly<Record<string, string>>;
  /** Its pages stand in the frame of the project, as the project's own do. */
  framed?: boolean;
  /** The folder with its sentences in other languages: `fr.json`, `{ "Your map": "Votre carte" }`. */
  words?: string;
  /** What it adds to signing in: plugins of Better Auth. Asked for with the first who signs in. */
  auth?: (
    here: Pick<Host, "url">,
  ) => Promise<NonNullable<NonNullable<AuthConfig["more"]>["plugins"]>>;
  /** Runs each time the project starts, and in development after each change. */
  begin: (here: Host) => Promise<Addition> | Addition;
}
/** The project with all that was added to it. */
export type Assembled = Awaited<ReturnType<typeof withAddOns>>;

const failed = (error: Error, by: string): Response =>
  (SawhorseError.is(error) ? error : unexpected(error, by)).toResponse();

/** Begins the add-ons one after the other, in the order of the configuration. */
export async function withAddOns(
  machine: Machine,
  { name, port, addOns }: FullConfig,
  own: Thing[],
  people: People,
  show?: (text: string) => void,
) {
  let things = own;
  const url = urlOf(port);
  const here: Host = { ...people, machine, name, url, show, shown: shownOf, things: () => things };
  const before = new Hono();
  const ready: Addition["ready"][] = [];
  before.onError((error, { req }) => failed(error, req.path));
  for (const { name: by, begin } of addOns) {
    const added = await begin(here);
    const brought = (added.things ?? []).map((made) =>
      thingOf(made, { file: `add-on ${by}`, exported: made.name }),
    );
    things = withoutDoubles([...things, ...brought]);
    ready.push(added.ready);
    const { answer } = added;
    if (answer)
      before.all(`/api/${by}/*`, async ({ req }) => {
        let cookies: readonly string[] = [];
        const said = await answer(req.raw, async () => {
          const asker = await people.whoAsks(req.raw);
          cookies = asker.cookies;
          return asker;
        });
        const whole = new Response(said.body, said);
        for (const cookie of cookies) whole.headers.append("set-cookie", cookie);
        return whole;
      });
  }
  return {
    things,
    before,
    /** Makes the tables, and then what builds on them. `careful`: what can't be taken back waits for `migrate`. */
    async apply(careful?: boolean) {
      await machine.apply(
        things.map(({ made }) => made),
        careful,
      );
      for (const one of ready) await one?.();
    },
  };
}
