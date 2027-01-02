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

// in an action, a job, a tool: not at the top of a file
const most = seats.get({ who, country: "FR" });

// on a page
import type * as all from "../settings.ts";
const now = useSettings<typeof all>({ country: "FR" }); // now?.seats, now?.hello({ name })
```

- The pages are at `/admin/settings`, for the role `admin` or `settings(all, { roles: ["editor"] })`.
- `by` says for whom it may differ. When two exceptions fit, the later word wins. `who` gives `person` and `organization`. Words of your own: `by: ["plan"]`, with `choices: { plan: ["free", "pro"] }` beside `roles`, or `find: { country: ({ person }) => … }`.
- Any schema works: `z.object` is a group, `field.list` has lines. Records belong in a model.
- Pages get only what is public: `true` for everybody, `"signed-in"` or `"role:keeper"`. Only what comes of some: `canPay = outcome(() => !practice.get(), { public: true })`. `useSettings<typeof all>({}, ["seats"])` sends only these.
- `needsApproval: "owner"`: a change waits for the yes of that role.
- A new name in the code? `was: "oldName"` keeps what was changed.
- `roles` and `limit` of an action and `schedule` of a job take a function: `limit: () => pace.get()` with "20 per hour" in it.
