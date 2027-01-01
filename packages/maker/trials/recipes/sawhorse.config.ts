import { editor } from "@sdk-e/sawhorse-editor";
import { noRobots } from "@sdk-e/sawhorse-no-robots";
import { pdf } from "@sdk-e/sawhorse-pdf";
import { config } from "sawhorse";
import { seo } from "@sdk-e/sawhorse-seo";
import { telemetry } from "@sdk-e/sawhorse-telemetry";
import { writeToUs } from "./src/actions/write-to-us.ts";
import { card } from "./src/papers/card.tsx";

export default config({
  name: "recipes",
  files: { place: ".files" },
  languages: ["en", "fr"],
  addOns: [
    editor(),
    noRobots({ forms: [writeToUs] }),
    pdf({ papers: [card] }),
    seo({
      pages: { "/recipes/:slug": "recipe" },
      feeds: { "/feed.xml": { of: "recipe", title: "New recipes", page: "/recipes/:slug" } },
      hide: ["/write"],
    }),
    telemetry(),
  ],
  auth: { roles: { editor: [process.env.EDITOR_MAIL ?? "editor@example.com"] } },
});
