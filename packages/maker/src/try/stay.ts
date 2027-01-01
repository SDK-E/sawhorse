import { existsSync, readdirSync, readFileSync } from "node:fs";
import { brokenIn } from "./visitor.ts";
import type { Running } from "./project.ts";

/** So many go through it at the same time. */
const VISITORS = 6;
/** Lines to visitors and the files of a database come and go. */
const MORE_FILES = 60;
const MORE_MEMORY = 200;
/** What a page brings along or leads to: pictures in all their sizes, scripts, its looks, other pages. */
const BROUGHT = /["\s](\/[^\s"<>#,]+)(?=[",\s])/g;

const wait = (time: number): Promise<void> => new Promise((done) => setTimeout(done, time));

/** How much a program holds, as far as this computer tells. */
function heldBy(pid: number): { files: number; memory: number } {
  if (!existsSync(`/proc/${pid}/fd`)) return { files: 0, memory: 0 };
  const memory = /VmRSS:\s+(\d+)/.exec(readFileSync(`/proc/${pid}/status`, "utf8"))?.[1];
  return { files: readdirSync(`/proc/${pid}/fd`).length, memory: Number(memory ?? 0) / 1024 };
}

/** One visit to an address: whole, only asked about, as it was seen before, or left halfway. */
async function ask(address: string, way: number): Promise<{ status: number; text: string }> {
  const gone = new AbortController();
  const late = setTimeout(() => gone.abort(new Error("gave no answer in 20 s")), 20_000);
  try {
    const method = way === 1 ? "HEAD" : "GET";
    const answer = await fetch(address, { method, signal: gone.signal });
    const { status, headers } = answer;
    if (way === 2) {
      await answer.body?.getReader().read();
      gone.abort();
      return { status, text: "" };
    }
    const text = await answer.text();
    const tag = headers.get("etag");
    if (way === 3 && tag)
      await (await fetch(address, { headers: { "if-none-match": tag } })).text();
    return { status, text: headers.get("content-type")?.includes("html") === false ? "" : text };
  } finally {
    clearTimeout(late);
  }
}

/**
 * Lets visitors go through a running project for a while, as they do when it is live: many at once, and some
 * leave before a picture is there. Gives back what was wrong: it ended, holds more and more, or failed.
 */
export async function stay(running: Running, paths: string[], seconds: number): Promise<string[]> {
  const { at, pid, lives, said } = running;
  const wrong = new Set<string>();
  const toSee = new Set(paths);
  const began = Date.now();
  const past = () => Math.round((Date.now() - began) / 1000);
  const visitor = async (first: number): Promise<void> => {
    for (let n = first; lives() && past() < seconds; n++) {
      const all = [...toSee];
      const path = all[n % all.length] as string;
      try {
        const { status, text } = await ask(at + path, Math.floor(n / all.length) % 4);
        if (status >= 500) wrong.add(`${path}: answers ${status} to visitors`);
        for (const [, brought = ""] of text.matchAll(BROUGHT))
          if (!brought.startsWith("//") && toSee.size < 200)
            toSee.add(brought.replaceAll("&amp;", "&"));
      } catch (error) {
        if (lives()) wrong.add(`${path}: ${(error as Error).message}`);
      }
      await wait(20);
    }
  };
  const visits = Promise.all(Array.from({ length: VISITORS }, (_, n) => visitor(n * 7)));
  // It may take what it needs at first. What counts is what it takes after that.
  await wait((seconds * 1000) / 4);
  const before = lives() ? heldBy(pid) : undefined;
  await visits;
  if (!lives()) return [`ended by itself after ${past()} s with visitors:\n${said().slice(-1500)}`];
  await wait(1000);
  const after = heldBy(pid);
  const files = after.files - (before?.files ?? 0);
  const memory = Math.round(after.memory - (before?.memory ?? 0));
  if (/ is gone from its place/.test(said())) wrong.add("has lost files that visitors asked for");
  for (const line of brokenIn(said())) wrong.add(line);
  if (files > MORE_FILES) wrong.add(`left ${files} files open after ${seconds} s with visitors`);
  if (memory > MORE_MEMORY) wrong.add(`took ${memory} MB more in ${seconds} s with visitors`);
  return [...wrong];
}
