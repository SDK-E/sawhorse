import { inc, type ReleaseType } from "semver";
import { Problem } from "./shell.ts";

/** Conventional Commits 1.0.0, https://www.conventionalcommits.org */
const TITLE =
  /^(?<kind>feat|fix|perf|refactor|docs|test|chore|ci)(?:\([\w-]+\))?(?<breaks>!)?: (?<what>\S.*)$/;
const DRAFT = /^(?:WIP|Draft):\s*/i;

export interface Title {
  kind: string;
  breaks: boolean;
  what: string;
  text: string;
}

export function readTitle(raw: string): Title {
  const text = raw.replace(DRAFT, "").trim();
  const parts = TITLE.exec(text)?.groups;
  if (!parts) {
    throw new Problem(
      `The title "${text}" says no kind. Write "feat: ...", "fix: ...", "feat!: ..." when the door ` +
        `breaks, or perf, refactor, docs, test, chore, ci. The version follows from it.`,
    );
  }
  return { kind: parts["kind"]!, breaks: parts["breaks"] === "!", what: parts["what"]!, text };
}

/**
 * The version a change leads to, or nothing when users of the part would see no difference.
 * Below 1.0.0 a break counts as a middle number, as Semantic Versioning has it.
 */
export function nextVersion(current: string | undefined, title: Title): string | undefined {
  if (!current) return "0.1.0";
  const step = stepOf(title, current.startsWith("0."));
  return step ? (inc(current, step) ?? undefined) : undefined;
}

function stepOf(title: Title, early: boolean): ReleaseType | undefined {
  if (title.breaks) return early ? "minor" : "major";
  if (title.kind === "feat") return "minor";
  if (["fix", "perf", "refactor"].includes(title.kind)) return "patch";
  return undefined;
}
