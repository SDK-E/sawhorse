# Maps

Shops near somebody, the way to an evening, where a delivery goes: a place is a field, and a map is a part of a page.

```
pnpm add @sdk-e/sawhorse-maps
```

```ts
// sawhorse.config.ts
import { maps } from "@sdk-e/sawhorse-maps";
import { config } from "sawhorse";

export default config({
  addOns: [maps({ start: { near: { latitude: 48.86, longitude: 2.34 }, within: 10 } })],
});
```

`start` is what an empty map shows: the town most of your places are in, and how many kilometres around it. Left out, it is the whole earth.

## A place as a field

```ts
// src/models/shop.ts
import { field, model } from "sawhorse";

export const shop = model({
  name: "shop",
  read: "everybody",
  fields: { name: field.text(), at: field.position() },
});
```

It holds `{ latitude, longitude }`. A form shows a map for it: somebody presses where it is, moves the pin, or takes the place they are at. In a table it leads to a map.

## What is near

```ts
await shop.list({ where: { at: { near: here, within: 5 } } });
```

Five kilometres at most, as the crow flies. PostgreSQL works it out for each record, which takes no time worth naming for tens of thousands. For the nearest first, put them in order yourself: `distance(one, other)` from `@sdk-e/sawhorse-maps`, and from `@sdk-e/sawhorse-maps/react` on a page, gives the kilometres between two places.

## A map on a page

```tsx
// src/pages/shops.tsx
import { PlacesMap, type Around } from "@sdk-e/sawhorse-maps/react";
import { useState } from "react";
import { Page, useList } from "sawhorse/react";
import { shop } from "../models/shop.ts";

const TOWN = { near: { latitude: 48.86, longitude: 2.34 }, within: 5 };

export default function Shops() {
  const [view, setView] = useState<Around>(TOWN);
  const { rows } = useList(shop, { where: { at: view }, limit: 500 });
  return (
    <Page title="Shops">
      <PlacesMap
        view={TOWN}
        onMove={setView}
        places={rows.map(({ id, name, at }) => ({ at, title: name, href: `/shops/${id}` }))}
      />
    </Page>
  );
}
```

Each place has `at` and a `title`, and may have a `text` and the `href` of its page. Pins that would lie on each other are one, with their number, and pressing it goes closer. Without `view` the map shows all of them. `onMove` hears what part is looked at, just as `where` takes it, so the list follows the map. The page scrolls on over the map: people zoom with Ctrl or with two fingers.

What draws the map comes only when one is shown, about 300 kB. Whoever can't see it goes from pin to pin with the keyboard and hears each title. Say what matters in the page as well, in a list.

## Where the map comes from

Left alone, it comes from [OpenFreeMap](https://openfreemap.org): free, without a key, also for a business, and without any promise that it is always there. The browsers of your visitors fetch it from there, so its servers see their addresses. Your privacy page should say so.

**Another service.** `maps({ style: { light: "https://…/style.json", dark: "https://…/dark.json" } })` takes any style that MapLibre reads, as most companies for maps have one.

**A map of your own.** One file holds the map of a town, a country or the earth, and your server gives each browser the pieces it looks at. Nobody else hears of it:

```
pmtiles extract https://build.protomaps.com/20261231.pmtiles paris.pmtiles --bbox=2.1,48.7,2.6,49.0
```

```ts
maps({ file: "paris.pmtiles" });
```

[`pmtiles`](https://docs.protomaps.com/pmtiles/cli) is a program of Protomaps, and the newest day stands at [maps.protomaps.com/builds](https://maps.protomaps.com/builds). Paris takes some 60 MB, the earth 130 GB. `file` may also be an address, such as one in your own bucket.

What is written at the corner of the map has to stay there: the data is free because those who made it are named.

## Finding an address

```ts
maps({ find: { service: process.env.PLACES!, perSecond: 5 } });
```

Forms then have a field to look for an address, and an agent gets the tool: `tools: { findPlace }`, from `@sdk-e/sawhorse-maps`. `service` is the address of any search that answers like Nominatim, the one of OpenStreetMap, with your key in it where it wants one. What was asked once isn't asked again, and never more often than `perSecond`, which is once if left out.

Nobody is asked unless you name a service, for each has its rules:

- **A company** such as [LocationIQ](https://locationiq.com) answers in the same way, asks for a key and has a free plan.
- **Your own** [Nominatim](https://nominatim.org) finds as much as you want in the countries you put into it.
- **The public one**, `https://nominatim.openstreetmap.org/search`, runs on gifts. Read [its rules](https://operations.osmfoundation.org/policies/nominatim/) before you name it, and decide for yourself whether they fit what you build: one question a second for all your users together, a moderate number of them, no list of addresses one after the other, nothing personal in what is asked, and OpenStreetMap named where people see the result. It may refuse you at any time, so keep the address in a setting that changes without a new version.

A question goes out when somebody presses "Search", not for every letter.
