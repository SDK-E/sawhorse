import { existsSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { SawhorseError } from "@sdk-e/sawhorse-core";
import { readEnv } from "../project.ts";

/** Runs what was built, with the settings in `.env`. In a container `node server.js` is enough. */
export async function start(root: string, port: string | undefined): Promise<void> {
  const file = join(root, "dist/server.js");
  if (!existsSync(file))
    throw new SawhorseError("not_configured", "Nothing is built yet. Run: sawhorse build");
  readEnv(root);
  process.env["NODE_ENV"] ??= "production";
  if (port) process.env["PORT"] = port;
  await import(pathToFileURL(file).href);
}
