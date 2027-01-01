import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { editor } from "@sdk-e/sawhorse-editor";
import { meaning } from "@sdk-e/sawhorse-meaning";
import { noRobots } from "@sdk-e/sawhorse-no-robots";
import { pdf } from "@sdk-e/sawhorse-pdf";
import { search } from "@sdk-e/sawhorse-search";
import { seo } from "@sdk-e/sawhorse-seo";
import { telemetry } from "@sdk-e/sawhorse-telemetry";
import { config } from "sawhorse";
import { writeToUs } from "./src/actions/write-to-us.ts";
import { card } from "./src/papers/card.tsx";

// A release doesn't wait for somebody else's server: the model is used where it has been fetched before.
const model = meaning();
const there = existsSync(join(homedir(), ".cache/sawhorse", model.modelId));

export default config({
  name: "recipes",
  files: { place: ".files" },
  languages: ["en", "fr"],
  addOns: [
    editor(),
    noRobots({ forms: [writeToUs] }),
    pdf({ papers: [card] }),
    search({ pages: { recipe: "/recipes/:slug" }, ...(there && { meaning: model }) }),
    seo({
      pages: { "/recipes/:slug": "recipe" },
      feeds: { "/feed.xml": { of: "recipe", title: "New recipes", page: "/recipes/:slug" } },
      hide: ["/write"],
    }),
    telemetry(),
  ],
  auth: { roles: { editor: [process.env.EDITOR_MAIL ?? "editor@example.com"] } },
});
