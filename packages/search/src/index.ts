// The door: what others may use. One line each, with two kinds of project that need it.
export { search } from "./search.ts"; // for: support desk, internal tool
export { find } from "./find.ts"; // for: online shop, support desk
export { finder } from "./find.ts"; // for: chatbot, team of agents
export { documents } from "./documents.ts"; // for: support desk, learning platform
export type { SearchOptions } from "./search.ts"; // for: support desk, internal tool
export type { FindOptions, Found } from "./find.ts"; // for: online shop, support desk
export type { Engine, EngineRecord } from "./engine.ts"; // for: online shop, support desk
export type { MeaningModel } from "./meaning.ts"; // for: support desk, online shop
