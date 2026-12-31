# settings

Values an administrator changes while the project runs: prices, switches, hours, steps, texts. For everybody, or for a country, a company, a person. An add-on of `sawhorse`.

```ts
// src/settings.ts
import { setting, text } from "@sdk-e/sawhorse-settings";
import { field } from "sawhorse";

export const seats = setting(field.number().min(1).default(12), {
  title: "Seats", section: "Tables", by: ["country", "organization", "person"], public: true,
});
export const hello = text({ en: "Hello {name}", fr: "Bonjour {name}" }, { public: true });

// sawhorse.config.ts
import * as all from "./src/settings.ts";
export default config({ addOns: [admin(), settings(all)] });

// in an action, a job, a tool: from memory, nothing to wait for
const most = seats.get({ who, country: "FR" });

// on a page
import type * as all from "../settings.ts";
const now = useSettings<typeof all>({ country: "FR" }); // now?.seats, now?.hello({ name })
```

- The pages are at `/admin/settings`, for the role `admin` or `settings(all, { roles: ["editor"] })`. Each change has a reason, stands in the history and can be taken back.
- `by` says for whom it may differ. When two exceptions fit, the later word wins. `who` gives `person` and `organization`. Words of your own: `by: ["plan"]`, and `choices: { plan: ["free", "pro"] }` beside `roles`. `find: { country: ({ person }) => … }`: a word found from whoever asks.
- Every program has a change within about a second. Without the database the last ones stay.
- Any schema works: `z.object` is a group, `field.list` has lines. Records belong in a model.
- Pages get only what is `public: true`.
- `needsApproval: "owner"`: a change waits for the yes of that role.
- Read it inside `execute`, not at the top of a file. Where a second try must see the same, put it in a `step`.
- A new name in the code? `was: "oldName"` keeps what was changed. A value that no longer fits doesn't count, and the page says so.
- `roles` and `limit` of an action and `schedule` of a job take a function: `limit: () => pace.get()` with "20 per hour" in it.
