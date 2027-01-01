# A project inside another

A shop, a blog and a help desk can each be a project of their own, with their own folder, tests and people who work on them. A fourth one brings them together, on one address, with one sign-in and one database:

```ts
// sawhorse.config.ts
export default config({
  name: "Town",
  projects: { "/shop": "../shop", "/blog": "@you/blog" },
});
```

On the left the address, on the right a folder, or a package that `pnpm add` brought. Nothing changes in the projects themselves: each still runs alone with `pnpm dev`.

## What happens

- **Pages** get the address in front: `/orders` of the shop is `/shop/orders`. Its links go along, `<a href="/orders">` too. A page of your own at the same address comes first.
- **The frame** is yours: `src/pages/layout.tsx` stands around all pages, and stays while one goes from one project to the other. The menu of the shop becomes a line above its pages.
- **Models, actions, agents, jobs** and the rest work as if they lay in your folders. A listener here can hear what happens in the shop, and one action can save in both, or in neither.
- **Folders of skills and documents** are found in the project they belong to, also when it is built.
- **Files in `public`** are there under their own names. Yours comes first.

## Whose configuration counts

Yours: name, model, sign-in, mail, files, languages and port. Words that a project brings make its languages yours: with `translated` in `sawhorse.config.ts` they count only where its pages are (`sawhorse docs languages`). Add-ons are put together. When two projects bring the same one, yours counts, and without one of yours it stops and says so. Of a package made for `sawhorse` that you have too, all of them get your copy, in your version. `.env` is yours as well: `pnpm sawhorse doctor` names what is missing.

## Two of the same name

Names are shared. When two projects both have an `order`, it doesn't start:

```
✗ Two things are called "order": ../shop/src/models/order.ts and ../desk/src/models/order.ts. Rename one.
```

## Good to know

- A path that a script puts together itself, as in `location.assign("/orders")` or in a mail, leads to `/orders` first. Where no page is, it goes on to the project that has one.
- A page loads the `.css` files that it, its layouts and its parts import. Once loaded they stay, so name your classes so that they don't meet.
- A project that is in here can have projects of its own.
