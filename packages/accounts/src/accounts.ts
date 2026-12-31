import { join } from "node:path";
import type { AddOn } from "sawhorse";

const PAGES = ["", "/devices", "/keys", "/organization"];

/** Pages at `/account` where people look after their name, their devices, their keys and their organization. A page of the project at one of these addresses comes first. */
export const accounts = (): AddOn => ({
  name: "accounts",
  pages: Object.fromEntries(
    PAGES.map((page) => [`/account${page}`, `@sdk-e/sawhorse-accounts/pages${page || "/account"}`]),
  ),
  framed: true,
  words: join(import.meta.dirname, "../words"),
  begin: () => ({}),
});
