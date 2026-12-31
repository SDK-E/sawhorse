import { identity } from "./identity.ts";

/*
 * At home every package lies under one scope. In public the framework itself has the plain name that people
 * type and import, and its parts lie under the scope of their owner: "@home/core" there is "@owner/name-core".
 * The names change on the way out, in the files and in the packages, so nothing at home has to know both.
 */
const { scope: HOME, framework: NAME, publicPrefix: PREFIX, npm: ON_NPM } = identity;
const OWNER = PREFIX.split("/")[0] as string;

type Change = readonly [find: RegExp, to: string];
const all = (pattern: string): RegExp => new RegExp(pattern, "gm");

/** Until the packages are on npm, a command that would ask npm for one of our names takes them from the public copy. */
const FROM_GITHUB = `github:${identity.path}`;
const NOT_ON_NPM: readonly Change[] = [
  [all(`pnpm create ${HOME}(?![\\w/-])`), `pnpm dlx ${FROM_GITHUB}`],
  [all(`pnpm dlx ${HOME}/${NAME}(?![\\w-])`), `pnpm dlx ${FROM_GITHUB}`],
];

/** From the special to the general: each looks at what those before it left. */
const CHANGES: readonly Change[] = [
  ...(ON_NPM ? [] : NOT_ON_NPM),
  // At home the framework is taken under another name than its own: `"name": "npm:@home/name@1.2.3"`.
  [all(`npm:${HOME}/${NAME}@`), ""],
  // The list of those who need not wait a week.
  [all(`^(\\s*- )"${HOME}/\\*"$`), `$1"${NAME}"\n$1"create-${NAME}"\n$1"${PREFIX}*"`],
  [all(`${HOME}/${NAME}(?![\\w-])`), NAME],
  [all(`${HOME}/create(?![\\w-])`), `create-${NAME}`],
  [all(`create ${HOME}(?![\\w/-])`), `create ${NAME}`],
  [all(`${HOME}/`), PREFIX],
  [all(`${HOME}(?=[:"'\`])`), OWNER],
];

/** In a lockfile a package that is taken under its own name is written without it. */
const IN_LOCKFILE: readonly Change[] = [
  [all(`((?:version|${NAME}): )'${HOME}/${NAME}@([^']+)'`), "$1$2"],
  [all(`, tarball: ${identity.host}/[^}]+`), ""],
];

const changed = (text: string, changes: readonly Change[]): string =>
  changes.reduce((now, [find, to]) => now.replace(find, to), text);

export const inPublic = (text: string): string => changed(text, CHANGES);
/** A package of ours also says where its documentation is. */
export const packageInPublic = (text: string): string =>
  text.includes('"homepage":')
    ? inPublic(text)
    : inPublic(text).replace(/^( +)"repository":/m, `$1"homepage": "${identity.site}",\n$&`);
export const lockfileInPublic = (text: string): string => inPublic(changed(text, IN_LOCKFILE));

/** The first page of an add-on, which says how to add it. */
export const pageInPublic = (text: string): string =>
  ON_NPM
    ? inPublic(text)
    : inPublic(text).replace(
        /^pnpm add .+\n```\n/m,
        `$&\nThe packages aren't on npm yet. In a project [started from this repository](${identity.public}#readme) this line works all the same: they lie in it already.\n`,
      );

/** Whether a name of home was left standing, which would lead people to a package that isn't ours. */
export const namesHome = (text: string): boolean => all(`${HOME}(?![\\w-])`).test(text);

/** What our public names and address say about their owner, which may be said nowhere else. */
export const withoutOwner = (text: string): string =>
  text
    .replaceAll(all(`${RegExp.escape(FROM_GITHUB)}(?![\\w-])`), "")
    .replaceAll(all(`${RegExp.escape(identity.public)}(?![\\w-])`), "")
    .replaceAll(all(`${RegExp.escape(identity.site)}(?![\\w-]|\\.\\w)`), "")
    .replaceAll(all(`${OWNER}(?=[:"'\`]|/${RegExp.escape(PREFIX.slice(OWNER.length + 1))})`), "");
