import { join } from "node:path";
import type { AddOn } from "sawhorse";

/** People of a company sign in with its own login. Its owner or an admin sets that up at `/account/company-login`. */
export const companyLogin = (): AddOn => ({
  name: "company-login",
  settings: ["APP_URL"],
  pages: { "/account/company-login": "@sdk-e/sawhorse-company-login/pages/company-login" },
  framed: true,
  words: join(import.meta.dirname, "../words"),
  ways: { companies: true },
  auth: async () => (await import("./plugins.ts")).plugins(),
  begin: () => ({}),
});
