# Contributing to Sawhorse

Thank you for wanting to help. You don't have to write code for it: an [issue](https://github.com/SDK-E/sawhorse/issues/new/choose) that says where you got stuck is worth a lot to us, and so is a note on how it went when you [tried something we never did](https://github.com/SDK-E/sawhorse#before-you-build-on-it).

## Before a large change

Please open an issue first. We keep Sawhorse small, and every package has a limit in lines that it may not pass. If only one kind of project needs a thing, it should be an add-on, and [anybody can publish one](https://sawhorse.sdk.enterprises/docs/add-ons) without asking us.

## Find your way

The framework is made of packages, each in its own folder under [`packages/`](packages). [This map](packages/sawhorse/src/README.md) says which file does what.

## Try a change

You need Node 26 and pnpm. The packages name each other by version and aren't on npm yet, so the first line fetches them from the releases:

```sh
node start.mjs part core
cd packages/core
pnpm maker check            # rules, types, layout and tests. --repair puts the layout right
```

The tests bring their own PostgreSQL, which runs on Linux with an Intel or AMD processor. On other systems `pnpm maker check` still checks the types and the layout.

To use your changed package in a project, run `pnpm --dir packages/core exec tsc --project tsconfig.build.json`, and then `pnpm link <path to packages/core>` in the project.

## Send it

- Keep it to one change, with a test that fails without it.
- What others may use is in `src/index.ts`. Write a sentence in `/** */` above each name there.
- Use plain words, in the code and in messages. A message should tell people what to do next.
- Leave `CHANGELOG.md` and the version alone. We write them when it lands.

We don't press the merge button here. Work on Sawhorse happens in another place, and each release arrives in this repository as one commit. So we take your change over with your name on it and run the same tests as for our own. It comes back with the next release, and then we close your pull request with a link to it.

By sending a change you agree that everybody gets it under the [MIT licence](LICENSE).

[SDK Enterprises](https://sdk.enterprises) makes Sawhorse and looks after it.
