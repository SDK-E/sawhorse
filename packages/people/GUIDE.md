# people

Who asks: signing in, sessions, organizations, roles, keys for other programs. Better Auth carries it, in the machine's own database.

Projects get this through `sawhorse` and write `auth: { … }` in their configuration. Alone:

    const people = await createPeople({ machine, name: "Workshop", mail: (mail) => send(mail) });
    await people.handler(request);                       // everything under /api/auth/
    const { who, agent, cookies } = await people.whoAsks(request);
    machine.start(action, input, { who, agent });

- Better Auth is loaded for the first who signs in or comes back signed in. Until then guests cost no memory for it, and its tables are not there.
- With nothing configured: a code by mail. A guest who signs in keeps what they did.
- `providers: ["google"]` and GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET. At Google, the way back is `/api/auth/callback/google`.
- `only: ["@school.example", "bo@home.example"]`, or `async (email) => …`: nobody else gets in.
- `names: true` asks newcomers for a name.
- `organizations: true`: `who` is `ana@acme`, asked again before each run. Roles there: `organization:owner`, `organization:admin`, `organization:member`.
- `roles: { admin: ["ana@workshop.example"] }`. An admin gives roles with POST `/api/auth/admin/set-role`.
- `apiKeys: true`: POST `/api/auth/api-key/create` with `{ name, metadata: { actions: ["book-repair"] } }`. The program sends `authorization: Bearer <key>`. It calls these actions only, never says yes for its person, and is dead once deleted.
- `people(who)`, `people({ role: "keeper" })` and `people({ email })`, inside `execute`: `[{ id, name, email, roles }]`. For add-ons, outside: `emailOf(who)` and `having("organization:owner", who)`.
- `organizations: true`, or its numbers: `{ members: 10_000, invitations: 10_000, invitesPerHour: 50 }` are those it has when you say nothing.
- `more`: anything else of Better Auth, as it is written there.
- `@sdk-e/sawhorse-people/react`: the page `/sign-in`, and `useUser()`: who is signed in, null for a guest. Signing out is `ask("/api/auth/sign-out", {})`, or the button on that page.
