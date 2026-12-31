import { fileURLToPath } from "node:url";

const at = (path: string): string => fileURLToPath(new URL(path, import.meta.url));

/** The examples import the package by its name. Tests give them the source, not what was built. */
export default {
  resolve: {
    alias: [
      { find: "@sdk-e/sawhorse-screens/live", replacement: at("src/live/index.ts") },
      { find: "@sdk-e/sawhorse-screens", replacement: at("src/index.ts") },
    ],
  },
};
