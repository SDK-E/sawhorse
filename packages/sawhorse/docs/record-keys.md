# Keys that belong to a record

A sensor in a greenhouse, a till in a shop, a printer in a branch, a customer's server: each calls by itself, and none of them is a person. With this add-on each gets a key of its own. What it sends is written down as the sensor's, `execute` knows which one it was, and it goes on when the person who set it up leaves.

For a program that acts for a person, take a key of that person: `sawhorse docs sign-in`. For a company that tells you something, a webhook: `sawhorse docs jobs`.

```
pnpm add @sdk-e/sawhorse-record-keys
```

```ts
// sawhorse.config.ts
import { recordKeys } from "@sdk-e/sawhorse-record-keys";
import { config } from "sawhorse";

export default config({ addOns: [recordKeys()] });
```

## Give a model keys

```ts
// src/models/sensor.ts
import { field, model } from "sawhorse";

export const sensor = model({
  name: "sensor",
  fields: { place: field.text() },
  keys: true,
});
```

```ts
// src/models/reading.ts
import { field, model } from "sawhorse";
import { sensor } from "./sensor.ts";

export const reading = model({
  name: "reading",
  fields: { sensor: field.link(sensor), degrees: field.number() },
  read: "with:sensor", // whoever may see the sensor
  write: "key:sensor", // the key of this very sensor, and nobody else
  history: false,
});
```

```ts
// src/actions/add-reading.ts
import { action, z } from "sawhorse";
import { reading } from "../models/reading.ts";
import { sensor } from "../models/sensor.ts";

export const addReading = action({
  name: "add-reading",
  by: sensor,
  inputSchema: z.object({ degrees: z.number().min(-60).max(80) }),
  execute: ({ degrees }, { record }) => reading.create({ sensor: record.id, degrees }),
});
```

`by: sensor` says that only the key of a sensor may call this, and `record.id` is the one whose key it was. **Begin with `record`, never with an id from the input**: whoever holds the key writes the input. With `write: "key:sensor"` the database refuses it too, when a sensor names another one.

The device sends what any program sends, and reads in the answer why something was refused:

```
curl https://greenhouse.example/api/actions/add-reading \
  -H "authorization: Bearer sensor_…" -H "content-type: application/json" -d '{"degrees": 21.5}'
```

A device that sends the same twice, because the net was gone, adds `-H "idempotency-key: 2027-01-05T18:00"`. Then it counts once.

## Make one

```tsx
import { Keys } from "@sdk-e/sawhorse-record-keys/react";

<Keys of={sensor} id={params.id} />;
```

It shows the keys of this sensor, who made each, when it was last used, and what it did last, with the reason where that was refused. Buttons make a key, stop it for a while and end it. The key itself is shown once, and only its hash is kept. Two are good at the same time, so that the new one works before the old one ends. `who={(by) => names[by]}` says what to call who made it.

Whoever may change a record looks after its keys. Name somebody else in the model: `keys: "role:keeper"`. Everybody else sees nothing there. Making one wants a sign-in of the last ten minutes, and an agent can't do it.

Many at once, for a box of new devices, in code that runs as the project:

```ts
import { keyFor } from "@sdk-e/sawhorse-record-keys";

const key = await asProject(() => keyFor(sensor, id, { name: "In the field" }));
```

What an action gives back is written down, so don't return a key: put it into the file or the mail where it belongs.

## What a key may, and when it ends

- **Only what names its model with `by`.** It is no person: no list, no page, no other action, and every rule for people refuses it. It sees its own record, and what the rules give with `with:sensor` and `key:sensor`. `write: ["own", "key:id"]` on the sensor lets it change itself, its battery for example.
- **60 calls a minute**, or what `limit` of the action says. Too many wrong keys from one address, and that address waits a minute.
- **It ends with the record**, in the same step, and when the record gets another owner: what the old one left somewhere must not write for the new one. Taking a removal back brings the record back, not its keys. While the organization is gone or its owner is locked out, it is good for nothing.
- **It doesn't end by itself**, or a device in a field would fall silent. Say `until` in `keyFor` for one that should.
- **When only the person leaves who made it**, it goes on.

In `<History>` and for a listener, such a call is by `record:sensor:<id>`.

## In a test

```ts
const north = await ana.run(() => sensor.create({ place: "North" }));
const key = await ana.run(() => asProject(() => keyFor(sensor, north.id, { name: "Test" })));
const device = await person();
const answer = await device.ask("/api/actions/add-reading", { degrees: 21 }, { authorization: `Bearer ${key}` });
expect(answer.status).toBe(200);
```
