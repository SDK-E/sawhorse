# @sdk-e/sawhorse-maps

Maps on pages, a field for a place, and places found by their name. MapLibre draws them, from data of OpenStreetMap.

```ts
addOns: [maps({ start: { near: { latitude: 48.86, longitude: 2.34 }, within: 10 } })];
```

A field is `at: field.position()`, from `sawhorse`. With this add-on forms show a map for it, and tables lead to one.

```tsx
import { PlacesMap } from "@sdk-e/sawhorse-maps/react";

<PlacesMap places={shops.map(({ name, at, id }) => ({ at, title: name, href: `/shops/${id}` }))} />;
```

- `onMove` hears what is looked at, as a list takes it: `where: { at: view }`.
- `distance(one, other)` gives kilometres.
- `file: "town.pmtiles"` is a map of your own, `style` the one of another service. Left out: OpenFreeMap, free and without a key.
- `find: { service }` finds addresses, in forms and for agents. Nothing is asked unless you name a service, for each has its rules.

All of it: `sawhorse docs maps`
