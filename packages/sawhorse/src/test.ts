/** What a project imports as `sawhorse/test`: for its tests and for `src/seed.ts`. Nothing of it goes live. */
export { fakeModel } from "@sdk-e/sawhorse-agents/test";
export { evaluate, type Case, type Evaluation } from "./develop/evaluate.ts";
export { fake } from "./develop/fake.ts";
export { mails } from "./develop/open.ts";
export { person, signIn, type AskAs, type Person } from "./develop/person.ts";
export { sample } from "./develop/sample.ts";
export { travel } from "./develop/travel.ts";
