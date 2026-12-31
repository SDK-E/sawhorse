# admin

Pages at `/admin` for whoever runs a project, made from what the project already says. An add-on of `sawhorse`.

```ts
// sawhorse.config.ts
import { admin } from "@sdk-e/sawhorse-admin";

export default config({ addOns: [admin()], auth: { roles: { admin: ["ana@shop.example"] } } });
```

- `Now`: what waits for a yes, what failed, what is at work. `Data`: every model with search, a form and the history of each record. `Actions`: each with its form and how it went. `Jobs`: when each last succeeded, when it is due next, and whether it fails or is overdue. `People`: roles, and who is locked out. `Agents`: runs, tokens, cost.
- Only people with the role `admin` get in, or those in `roles: ["keeper"]`. Keys of programs never do.
- It gives no rights. A list has what its model lets this person read: to see all records, put `role:admin` into `read`. `Add` is there where `write` covers every record.
- Of others' calls one sees who, what, when and the code of the error. `readErrors: true` lets them read the whole error; each reading is written down.
- When a job starts to fail, these people get a notice, and one more when it works again: one for each fault, not for each try. When a listener, a webhook or a workflow has failed for good, they get one too, and the next about the same error only after 7 days without it. The kind of these notices is `faults`, so a person can turn them off.
- To take it out: remove `admin()` and start the project without it, then run `drop schema admin cascade;` in its database. That removes the trigger that hears of faults. Left there, it writes a call for each fault that nothing in the project knows, and each of them fails.
- `prices: { "a-model": { read: 3, written: 15 } }, currency: "EUR"`: what a million tokens cost. Without it there are only tokens.
- `People` needs the role `admin`, whatever `roles` says: the sign-in shows people to nobody else.
