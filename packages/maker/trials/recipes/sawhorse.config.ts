import { config } from "sawhorse";
import { seo } from "@sdk-e/sawhorse-seo";

export default config({
  name: "recipes",
  files: { place: ".files" },
  languages: ["en", "fr"],
  addOns: [
    seo({
      pages: { "/recipes/:slug": "recipe" },
      feeds: { "/feed.xml": { of: "recipe", title: "New recipes", page: "/recipes/:slug" } },
      hide: ["/write"],
    }),
  ],
  auth: { roles: { editor: [process.env.EDITOR_MAIL ?? "editor@example.com"] } },
});
