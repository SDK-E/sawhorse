import { hasHome, identity, packageName, registryUrl } from "./identity.ts";
import { rsort } from "semver";
import { Problem } from "./shell.ts";

export interface Pull {
  number: number;
  title: string;
  state: "open" | "closed";
  draft: boolean;
  merged: boolean;
  merge_commit_sha: string | null;
  html_url: string;
  head: { sha: string; ref: string };
}

export interface Run {
  conclusion: string | null;
  html_url: string;
}

/**
 * "account:key", given only to the machine that lands changes. Without it requests go out bare,
 * and a builder's own way in (a proxy, a git helper) answers for them.
 */
const key = process.env["MAKER_KEY"];
export const authorization = key ? `Basic ${Buffer.from(key).toString("base64")}` : undefined;

async function ask(url: string, method: string, body?: unknown): Promise<Response> {
  if (!hasHome)
    throw new Problem("Only those who land changes can do this. `maker check` works everywhere.");
  const headers: Record<string, string> = { accept: "application/json" };
  if (authorization) headers["authorization"] = authorization;
  if (body !== undefined) headers["content-type"] = "application/json";
  return fetch(url, { method, headers, ...(body !== undefined && { body: JSON.stringify(body) }) });
}

/** One request to the code host. A missing thing is `undefined`; any other no stops the work. */
export async function dock<T>(
  method: string,
  path: string,
  body?: unknown,
): Promise<T | undefined> {
  const answer = await ask(`${identity.host}/api/v1/${path}`, method, body);
  if (answer.status === 404) return undefined;
  const text = await answer.text();
  if (!answer.ok) throw new Problem(`${method} ${path}: ${answer.status} ${text.slice(0, 300)}`);
  return (
    text && answer.headers.get("content-type")?.includes("json") ? JSON.parse(text) : text
  ) as T;
}

export const repositoryPath = (part: string): string => `repos/${identity.owner}/${part}`;

interface Published {
  versions: Record<string, { dist: { tarball: string } }>;
}

async function published(part: string): Promise<Published["versions"]> {
  const answer = await ask(`${registryUrl}${packageName(part).replace("/", "%2f")}`, "GET");
  if (answer.status === 404) return {};
  if (!answer.ok) throw new Problem(`The registry answers ${answer.status} for ${part}.`);
  return ((await answer.json()) as Published).versions;
}

/** Every published version of a part, newest first, whatever order they were published in. */
export const publishedVersions = async (part: string): Promise<string[]> =>
  rsort(Object.keys(await published(part)));

/** A published package, byte for byte. */
export async function packageOf(part: string, version: string): Promise<Uint8Array> {
  const found = (await published(part))[version];
  if (!found) throw new Problem(`${part} ${version} was never published.`);
  return new Uint8Array(await (await ask(found.dist.tarball, "GET")).arrayBuffer());
}
