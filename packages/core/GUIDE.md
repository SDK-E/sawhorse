# core

One table of calls, the machine at work on it, models.

Alone:

    const machine = await createMachine({ database: "file:data", find: () => greet });
    await machine.apply([repair]);
    machine.work();
    const { id } = await machine.start(greet, { name: "Ana" }, { who: "ana" });
    const { output } = await machine.settled(id);

- `database`: `postgres://…` or `file:` + a folder.
- After a pause or crash `execute` begins again from the top. What reaches outside goes in a `step`.
- `sql(…)` and models are saved with the call's end, as who asked, or not at all.
- Who asks: `ana`, `ana@acme`, `guest:…`. Sign-in replaces the SQL function `sawhorse.roles`.
