// The door: what others may use. One line each, with two kinds of project that need it.
export { createPeople } from "./people.ts"; // for: online shop, public api
export { people } from "./who.ts"; // for: internal tool, online shop
export { missingForAuth } from "./config.ts"; // for: online shop, booking site
export type { People } from "./people.ts"; // for: online shop, booking site
export type { Person } from "./who.ts"; // for: internal tool, online shop
export type { AuthConfig } from "./config.ts"; // for: online shop, internal tool
export type { SendMail } from "./config.ts"; // for: online shop, booking site
