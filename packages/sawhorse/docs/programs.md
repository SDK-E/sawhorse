# Other programs, Claude and ChatGPT

All that a page can do, a program can do too, with the same check, rights and record. Nothing has to be written for it.

- **Addresses:** `POST /api/actions/<name>` with JSON. An action with `effect: "read"` also answers `GET /api/actions/<name>?city=Rome`. Agents are at `/api/agents/<name>` and workflows at `/api/workflows/<name>`: both answer at once with an `id`, and `GET /api/calls/<id>` tells what became of it. A list is `GET /api/models/<name>?options={"limit":20}`.
- **The description:** `/api/openapi.json` tells all of it in the form other tools read, with every input. It shows only what the person who asks may do.
- **Twice is once:** send an `idempotency-key`, and the same request sent again does nothing new.
- **MCP:** `/mcp` is the address to give to Claude, ChatGPT or an editor. Each action, workflow, agent and list is a tool there. What needs a yes waits for the person in the project. The answer names the number of the call, so that it can be taken back: `sawhorse docs models`.

A program sends the key of its person: `authorization: Bearer <key>`. See `sawhorse docs sign-in` for making one. Whoever makes it chooses what it is for, and it does nothing else: no other action, no list, no agent, and no address of an add-on that doesn't say it takes such a key. Files take `begin-upload` to send one and `list-stored-file` to read one. While you develop, `http://localhost:3000/mcp` answers without a key, as a guest, and only on your own computer.
