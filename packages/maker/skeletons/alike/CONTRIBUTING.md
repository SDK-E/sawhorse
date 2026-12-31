# Changing something here

1. `git switch main && git pull && pnpm install`, then `git switch -c <name>`.
2. Make one change. Its test stands in `tests/`.
3. `pnpm maker check`, and `pnpm maker check --repair` for layout.
4. Commit, then `pnpm maker send "feat: what users get" --why "who asked for it"`.
   It waits until the change is landed and published, or says what is red.

**The title decides the version** ([Conventional Commits](https://www.conventionalcommits.org)):
`feat:` a middle number, `fix:` `perf:` `refactor:` a last number, `feat!:` breaks the door,
`docs:` `test:` `chore:` `ci:` publish nothing.

**The rules**

- What others may use stands in `src/index.ts`, one line each, with the planned part that asked.
  Nobody asked, not built. The sentence above each name, in `/** */`, goes into the guide by
  itself: don't list names in `GUIDE.md`. It says how to begin, and what is easy to get wrong.
- A part leans only on parts of lower floors. `pnpm maker take core` takes the newest `core`,
  and writes it into `package.json` in both places it needs.
- `CHANGELOG.md` and the version are written by the machine.
- Files that say "kept alike" in a red check are changed in Maker, not here.
