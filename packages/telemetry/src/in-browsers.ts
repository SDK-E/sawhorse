import type { Event } from "@sentry/core";
import { z } from "sawhorse";
import { framesOf } from "./frames.ts";
import { routesOf } from "./routes.ts";
import type { Here } from "./telemetry.ts";

/** What a page tells of an error. */
const TOLD = z.object({
  name: z.string().regex(/^\w{1,60}$/),
  message: z.string().max(2000),
  stack: z.string().max(12_000),
  path: z.string().max(2000),
});
/** Everybody can write here, so it is short, and no more than these reach whoever pays for each. */
const BYTES = 20_000;
const A_MINUTE = 30;
const BROWSER = /(?:Firefox|Edg|OPR|Chrome|Version)\/\d+/;

const isOurs = ({ method, headers }: Request): boolean =>
  method === "POST" &&
  headers.get("sec-fetch-site") === "same-origin" &&
  Number(headers.get("content-length") ?? BYTES) < BYTES;

/** Answers the pages that tell what broke, and sends it on. */
export function hearPages(here: Here, send: (event: Event) => void) {
  const routeOf = routesOf(here);
  let minute = 0;
  let left = 0;
  const hear = async (request: Request): Promise<void> => {
    const now = Math.floor(Date.now() / 60_000);
    if (now !== minute) [minute, left] = [now, A_MINUTE];
    if (left === 0 || !isOurs(request)) return;
    const { data } = TOLD.safeParse(await request.json().catch(() => undefined));
    if (!data) return;
    const frames = await framesOf(data.stack);
    // Else it broke in something that visitors have added to their browser themselves.
    if (frames.length === 0 || left-- <= 0) return;
    const { name: type, message: value, path } = data;
    const [browser = "other"] = BROWSER.exec(request.headers.get("user-agent") ?? "") ?? [];
    send({
      level: "error",
      exception: { values: [{ type, value, stacktrace: { frames } }] },
      transaction: routeOf(path),
      tags: { browser },
    });
  };
  return async (request: Request): Promise<Response> => {
    await hear(request);
    return new Response(null, { status: 204 });
  };
}
