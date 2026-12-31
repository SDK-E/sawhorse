/** The pages, to put into a page of your own. */
export { Account } from "./account.tsx";
export { Devices } from "./devices.tsx";
export { Keys } from "./keys.tsx";
export { Organization } from "./organization.tsx";
/** For a page of your own: `if (canPasskey()) await addPasskey("My phone")`. */
export { addPasskey, canPasskey } from "./passkey.ts";
