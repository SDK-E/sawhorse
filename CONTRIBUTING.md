# Changing something

**Where to look first:** [the map of the code](packages/sawhorse/src/README.md). It says which file does what, and what lies in the other parts.

**How this repository works.** Sawhorse is made of parts, each in its folder under `packages/`. We work on them in another place, and every release arrives here by itself, as one commit. So a pull request isn't merged with the button: we take your change over with your name on it, it goes through the same tests as ours, and it comes back with the next release. Then we close the pull request with a link to it.

**Before a large change, open an issue.** Sawhorse is kept small on purpose: each part has a limit in lines, and what only one kind of project needs becomes an add-on. Anybody can publish add-ons, there is nothing to ask for: `packages/sawhorse/docs/add-ons.md`.

## Try a change

You need Node 26 or newer and pnpm. Each part stands alone, and names the others by version. They aren't on npm yet, so the first line brings them from the releases:

```
node start.mjs part core
cd packages/core
pnpm maker check            # rules, types, layout and tests. --repair puts the layout right
```

The tests bring their own PostgreSQL; it runs on Linux with an Intel or AMD processor. On another system `pnpm maker check` still says whether types and layout are right.

To use a changed part in a project: `pnpm --dir packages/core exec tsc --project tsconfig.build.json`, then `pnpm link <path to packages/core>` in the project.

## What we look at

- One change, with a test that fails without it.
- What others may use stands in `src/index.ts`, with a sentence in `/** */` above each name.
- Plain words, in the code and to people who use it. A message says what to do next.
- No change to `CHANGELOG.md` or a version: they are written when it lands.

By sending a change you agree that it is given to everybody under the [MIT licence](LICENSE).
