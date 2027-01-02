import { AsyncLocalStorage } from "node:async_hooks";
import { setReader, type Reader } from "@sdk-e/sawhorse-helpers";
import { readerIn } from "./words.ts";

const pages = new AsyncLocalStorage<Reader>();
setReader(() => pages.getStore());

/** Draws a page for its reader. Where their clock stands is not known before the browser says it. */
export const readBy = <T>(language: string, at: number, work: () => T): T =>
  pages.run({ ...readerIn(language), zone: "UTC", drawn: new Date(at).toISOString() }, work);
