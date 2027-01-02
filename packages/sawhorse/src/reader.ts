import { AsyncLocalStorage } from "node:async_hooks";
import { setReader, type Reader } from "@sdk-e/sawhorse-helpers";
import { readerIn } from "./words.ts";

const pages = new AsyncLocalStorage<Reader>();
setReader(() => pages.getStore());

/** The moment a page is drawn at, and the time zone of the project. Where the reader's clock stands is not known before the browser says it. */
export interface Clock {
  at: number;
  zone: string;
}
export const readBy = <T>(language: string, { at, zone }: Clock, work: () => T): T =>
  pages.run({ ...readerIn(language), zone, drawn: new Date(at).toISOString() }, work);
