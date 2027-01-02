# maker

Makes a part of the framework, checks it, lands changes and publishes them. Run it as `pnpm maker <command>`.

| You want to | Run |
|---|---|
| Begin a part | `maker new part core --floor 1 --says "What it does, in one line"` |
| Use another part here | `pnpm maker take core` |
| Know whether all is well | `pnpm maker check`, with `--repair` for layout |
| See it as a stranger does | `pnpm maker try`, with names such as `web club` for only those, and `--pictures <folder>` to look at each page |
| Send your change | commit on a branch, then `pnpm maker send "feat: what users get" --why "who asked"` |

`send` stays until the change is on main and published, or prints what is red. No log to open.

**The road of a change.** The machine lays it on the newest main and tests that. Then it puts it on main, if main has not moved; else it tests again. Two changes on the same line are a COLLISION: merge `origin/main`, repair, `pnpm install`, send again.

**As a stranger.** Before anything of the framework or an add-on is published, the machine packs it, makes every starter and every project in Maker's `trials/` that uses it, and goes through each in a browser, built and in development: each page, each button, each form. Then all of them go on running for three minutes, with visitors who fetch everything, break off and come back: one that ends by itself, fills up or loses a file is red. So is an error anywhere. One more project, `letters`, is filled with the version people have now and goes on with the new one, for the framework also from its first public version: everybody still reads, writes, signs in and opens their files, and nobody sees what isn't theirs. An add-on that keeps something belongs in it too. A new add-on gets its place in one of those projects.

**The version** follows from the title: `feat` middle, `fix` `perf` `refactor` last, `!` breaks the door, the others publish nothing.

**The door** is `src/index.ts`, one line per name:

    export { thing } from "./thing.ts"; // for: online shop, habit tracker

What is not in it does not exist for others. Name two kinds of project from `src/kinds.ts` that have nothing to do with each other. When only one needs it, it is not built. The sentence in `/** */` above each name goes into the published guide by itself, so nobody lists names in `GUIDE.md`.

**Never by hand:** `CHANGELOG.md`, the version, and the files all repositories share (`maker alike` writes them again).

**A version that does harm.** Repair it with the next one, and name it in `package.json` in the same change: `"withdrawn": { "1.2.3": "Nobody could open a file." }`. The changelog, the releases and `sawhorse upgrade` warn of it. What people must know of a version goes in `"important"` the same way. `--why` stays at home.
