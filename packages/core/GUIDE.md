# core

Calls, the machine for them, models. Alone:

    const machine = await createMachine({ database: "file:data", find: () => greet });
    await machine.apply([repair]);
    machine.work();
    const { id } = await machine.start(greet, { name: "Ana" }, { who: "ana" });
    const { output } = await machine.settled(id);

- `database`: `postgres://…` or `file:` + a folder.
- After a crash `execute` begins again: what goes outside is a `step`.
- All is saved at its end, or nothing.
- Who asks: `ana`, `ana@acme`, `guest:…`. Sign-in replaces the SQL function `sawhorse.roles`.
