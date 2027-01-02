import { useContext, useSyncExternalStore } from "react";
import { VisitContext } from "./visit.ts";

const listening = new Set<() => void>();
const listen = (tell: () => void) => {
  listening.add(tell);
  return () => void listening.delete(tell);
};
const shadeIn = (cookies: string): string => /(?:^|; )shade=(\w+)/.exec(cookies)?.[1] ?? "";

/** "light" or "dark", as the visitor chose. Empty: as the device is set. It is a cookie, so the server draws the page that way and nothing flashes. */
export function useShade(): string {
  const { shade = "" } = useContext(VisitContext);
  const now = () => (globalThis.document ? shadeIn(document.cookie) : shade);
  return useSyncExternalStore(listen, now, now);
}

/** Changes every page part at once, without loading anew. */
export function chooseShade(shade: string): void {
  const age = shade ? 31536000 : 0;
  document.cookie = `shade=${shade}; path=/; max-age=${age}; samesite=lax`;
  // For styles of the project itself that say `light-dark()`, of which a build makes these two. A server writes the same into its first line.
  const { style } = document.documentElement;
  style.colorScheme = shade;
  for (const one of ["light", "dark"])
    style.setProperty(`--lightningcss-${one}`, shade && (one === shade ? "initial" : " "));
  for (const tell of listening) tell();
}
