import { author, identity } from "./identity.ts";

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
/** A package of ours also says where its documentation is, and who makes it. */
export const packageInPublic = (text: string): string =>
  [["author", author] as const, ["homepage", identity.site] as const].reduce(
    (now, [name, value]) =>
      now.includes(`"${name}":`)
        ? now
        : now.replace(
            /^( +)"repository":/m,
            `$1"${name}": ${JSON.stringify(value, null, 2).replaceAll("\n", "\n  ")},\n$&`,
          ),
    inPublic(text),
  );
export const lockfileInPublic = (text: string): string => inPublic(changed(text, IN_LOCKFILE));

const PICTURES = `${identity.public}/raw/main/packages/${NAME}/pictures`;
/** The sign above a page, for a light screen and for a dark one. */
const SIGN = `<a href="${identity.site}"><picture><source media="(prefers-color-scheme: dark)" srcset="${PICTURES}/sign-dark.svg"><img src="${PICTURES}/sign.svg" alt="Sawhorse" height="32"></picture></a>`;

/** The first page of an add-on, which says how to add it. The framework's own has all this already. */
export const pageInPublic = (text: string): string => {
  const page = inPublic(text);
  if (page.includes(identity.madeBy)) return page;
  const added = ON_NPM
    ? page
    : page.replace(
        /^pnpm add .+\n```\n/m,
        `$&\nThe packages aren't on npm yet. In a project [started from this repository](${identity.public}#readme) the line works anyway, because they're in it already.\n`,
      );
  return `${SIGN}\n\n${added.trimEnd()}\n\nMade by ${identity.madeBy}.\n`;
};

/** Whether a name of home was left standing, which would lead people to a package that isn't ours. */
export const namesHome = (text: string): boolean => all(`${HOME}(?![\\w-])`).test(text);

const { name: MAKER, url: MAKERS } = author;
const [AS_NAME, AS_URL] = [MAKER, MAKERS].map((one) => RegExp.escape(JSON.stringify(one)));
/** The author of a package: both lines, and nothing else between the brackets. */
const AS_AUTHOR = all(`"author": ?\\{\\s*"name": ?${AS_NAME},\\s*"url": ?${AS_URL}\\s*\\}`);

/** A text without the places where it may name our owner: our public names and addresses, the one link to them, and the author of a package. */
export const withoutOwner = (text: string, file = ""): string =>
  (/(^|\/)package\.json$/.test(file) ? text.replaceAll(AS_AUTHOR, "") : text)
    .replaceAll(identity.madeBy, "")
    .replaceAll(all(`${RegExp.escape(FROM_GITHUB)}(?![\\w-])`), "")
    .replaceAll(all(`${RegExp.escape(identity.public)}(?![\\w-])`), "")
    .replaceAll(all(`${RegExp.escape(identity.site)}(?![\\w-]|\\.\\w)`), "")
    .replaceAll(all(`${OWNER}(?=[:"'\`]|/${RegExp.escape(PREFIX.slice(OWNER.length + 1))})`), "");
