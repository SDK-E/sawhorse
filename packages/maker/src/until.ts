import { setTimeout as pause } from "node:timers/promises";
import { Problem } from "./shell.ts";

const EVERY_SECONDS = 3;
const MINUTES = 15;

/** Waits for something the machine does elsewhere. */
export async function until(what: string, reached: () => Promise<boolean>): Promise<void> {
  for (let waited = 0; waited < MINUTES * 60; waited += EVERY_SECONDS) {
    if (await reached()) return;
    await pause(EVERY_SECONDS * 1000);
  }
  throw new Problem(`Waited ${MINUTES} minutes for ${what}. Look at its runs on the code host.`);
}
