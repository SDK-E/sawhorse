# Upgrades

One command takes a project to the newest version and says what changed for it.

```
pnpm sawhorse upgrade
```

It does this, in the project and in each that stands in it from a folder of yours:

1. It raises the framework and its add-ons together in `package.json`, and installs them.
2. It takes out an `overrides` line for one of our parts, once the new version brings that one or a later one.
3. It looks through your files for what works in another way now. What can be changed without a doubt, it changes. For the rest it says what to do, with file and line.
4. It checks the types, and ends with an error code when they no longer fit.
5. It lists what is new since your version.

```
  .
    sawhorse 0.40.0 0.50.0
    @sdk-e/sawhorse-core 0.39.1 was forced, no longer needed

  ✗ A sum on a page is in whole units, as in a model: 12.5, where it was 1250. Take out what multiplied or divided by 100.
    src/pages/price.tsx:4
```

Nothing is committed, so `git diff` shows all it did. Then `pnpm test`, and start `pnpm dev` again. Tables change by themselves at the next start: `sawhorse docs models`.

`pnpm sawhorse upgrade 0.50.0` takes that version, unless it did harm and was withdrawn: then it says why. `CHANGELOG.md` marks those too. A project from before 0.50 doesn't have the command yet, so the first time it comes from outside: `pnpm dlx github:SDK-E/sawhorse upgrade`.
