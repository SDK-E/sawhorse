# record-keys

Keys that belong to a record: a sensor, a till, a printer, a customer's server calls by itself, and what it sends is written down as its own. An add-on for `sawhorse`.

    pnpm add @sdk-e/sawhorse-record-keys

    // sawhorse.config.ts
    export default config({ addOns: [recordKeys()] });

    // the models
    sensor = model({ name: "sensor", fields: { … }, keys: true });
    reading = model({ name: "reading", fields: { sensor: field.link(sensor), … }, write: "key:sensor" });

    // the action that only a key of a sensor may call
    addReading = action({ name: "add-reading", by: sensor, inputSchema,
      execute: ({ degrees }, { record }) => reading.create({ sensor: record.id, degrees }) });

    // the page where somebody makes, stops and ends them
    import { Keys } from "@sdk-e/sawhorse-record-keys/react";
    <Keys of={sensor} id={params.id} />

    // many at once, in code that runs as the project
    const key = await asProject(() => keyFor(sensor, id, { name: "In the field" }));

- Begin with `record`, never with an id from the input: whoever holds the key writes the input. `key:sensor` makes the database refuse another sensor's id too.
- A key may only call what names its model with `by`. It ends with the record, and when the record gets another owner.
- Whoever may change a record looks after its keys, or whom `keys: "role:keeper"` names. It is shown once. Don't return one from an action: what an action gives back is written down.

All of it: `pnpm sawhorse docs record-keys`.
