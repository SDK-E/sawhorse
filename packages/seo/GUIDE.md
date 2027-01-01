# seo

Search engines find every page of a project, and people can follow what is new: a sitemap, robots.txt and feeds, made from its pages and models. An add-on for `sawhorse`.

    pnpm add @sdk-e/sawhorse-seo

    // sawhorse.config.ts
    export default config({
      addOns: [
        seo({
          pages: { "/recipes/:slug": "recipe" },
          feeds: { "/feed.xml": { of: "recipe", title: "New recipes", page: "/recipes/:slug" } },
          hide: ["/write"],
        }),
      ],
    });

- `/sitemap.xml` has every page without a placeholder by itself. For one with a placeholder `pages` says whose records fill it, by the name of the field: `:slug`, `:id`.
- Everything is read as a guest: what a guest may not see never stands in a map or a feed.
- `hide` leads nobody there. It doesn't protect anything: that is the work of `read` and `roles`.
- A feed is RSS as `.xml`, Atom as `.atom`, JSON Feed as `.json`. `item` says what is told of a record.
- Answers are kept for five minutes, in development not at all.

All of it: `pnpm sawhorse docs seo`.
