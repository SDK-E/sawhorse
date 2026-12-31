import { Anchor } from "@sdk-e/sawhorse-screens/live";
import * as dev from "react/jsx-dev-runtime";
import * as react from "react/jsx-runtime";

/** The JSX of a project's pages. It makes `<a href="/orders">` lead to the right page also in a joined project or in French. */
const within =
  <A extends unknown[]>(draw: (type: any, ...rest: A) => unknown) =>
  (type: unknown, ...rest: A): unknown =>
    draw(type === "a" ? Anchor : type, ...rest);

export { Fragment } from "react";
export const jsx = within(react.jsx);
export const jsxs = within(react.jsxs);
export const jsxDEV = within(dev.jsxDEV);
