import { SawhorseError, type AddOn } from "sawhorse";
import { answers } from "./answers.ts";
import { settle } from "./home.ts";
import { linkedAccount, note, PAGE, TABLES } from "./keep.ts";
import type { Service } from "./service.ts";

const isService = (one: unknown): one is Service => one instanceof Object && "hears" in one;

/** Gives the services to the project: `addOns: [integrations(services)]` after `import * as services from "./src/services.ts"`. */
export const integrations = (all: Readonly<Record<string, unknown>>): AddOn => ({
  name: "integrations",
  settings: ["INTEGRATIONS_KEY"],
  pages: { [PAGE]: "@sdk-e/sawhorse-integrations/page" },
  begin({ machine, url, show }) {
    const services = new Map(
      Object.values(all)
        .filter(isService)
        .map((one) => [one.name, one]),
    );
    // Several, with a comma between them: the first one locks, the others still open what they locked before.
    const secrets = (process.env["INTEGRATIONS_KEY"] ?? "").split(",").filter(Boolean);
    if (secrets.length === 0 && show) secrets.push("only while one builds");
    if (secrets.length === 0 || (!show && secrets.some((one) => one.length < 32)))
      throw new SawhorseError(
        "not_configured",
        "INTEGRATIONS_KEY needs 32 letters or more: openssl rand -base64 32",
      );
    settle({ machine, url, services, secrets });
    const heard = [...services.values()].flatMap(({ hears }) => hears);
    return {
      things: [linkedAccount, note, ...heard],
      answer: answers,
      ready: () => machine.rows(TABLES),
    };
  },
});
