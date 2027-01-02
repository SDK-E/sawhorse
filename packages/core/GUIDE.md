# core

Calls, the machine at work on them, models. Alone:

    const machine = await createMachine({ database: "file:data", find: () => greet });
    await machine.apply([repair]);
    machine.work();
    const { id } = await machine.start(greet, { name: "Ana" }, { who: "ana" });
    const { output } = await machine.settled(id);

- `database`: `postgres://…` or `file:` + a folder.
- After a crash `execute` begins again. What reaches outside goes in a `step`.
- All is saved with the call's end, or nothing.
- Who asks: `ana`, `ana@acme`, `guest:…`. Sign-in replaces the SQL function `sawhorse.roles`.
