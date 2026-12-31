import { DevWindow } from "@sdk-e/sawhorse-screens/window";
import { createElement } from "react";
import { createRoot } from "react-dom/client";

/** The window for whoever develops. It stands at `/_dev`, and at `/` until there is a first page. */
export const open = (): void =>
  createRoot(document.getElementById("root")!).render(createElement(DevWindow));
