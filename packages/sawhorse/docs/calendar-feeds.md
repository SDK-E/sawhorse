# Calendars people follow

Shifts, matches, bookings or deadlines in the calendar app people use every day. They follow an address once, and what changes in your project changes there.

```
pnpm add @sdk-e/sawhorse-calendar-feeds
```

```ts
// src/calendars.ts
import { calendarFeed } from "@sdk-e/sawhorse-calendar-feeds";
import { shift } from "./models/shift.ts";

export const shifts = calendarFeed({
  name: "shifts",
  title: "My shifts",
  of: shift,
  from: "start",
  to: "end",
  item: ({ id, place, off }) => ({
    title: "Shift",
    place,
    page: `/shifts/${id}`,
    cancelled: off,
  }),
});
```

```ts
// sawhorse.config.ts
import { calendarFeeds } from "@sdk-e/sawhorse-calendar-feeds";
import { config } from "sawhorse";
import { shifts } from "./src/calendars.ts";

export default config({ addOns: [calendarFeeds({ feeds: [shifts] })] });
```

```tsx
import { CalendarLink } from "@sdk-e/sawhorse-calendar-feeds/react";

<CalendarLink feed="shifts" mine title="My shifts" />;
```

The button opens a window with a way for Apple, Google and Outlook, and the address to copy for all others.

## Who sees what

| Address | Who reads it |
| --- | --- |
| `/api/calendar-feeds/shifts.ics` | everybody, with only what a guest may read. The button without `mine` |
| `/api/calendar-feeds/<secret>/shifts.ics` | whoever has it, with all that its owner may read now. The button with `mine` |
| `/api/calendar-feeds/shifts/<id>.ics` | who may read this record: one event, to put into a calendar once |

A calendar app can't sign in, so the address itself is the key. It ends when its owner makes a new one in the same window, leaves or is locked out.

## What stands in it

| | |
| --- | --- |
| `from`, `to` | the fields with its begin and end. `field.date()` makes whole days, and `to` is then the last one |
| `minutes` | how long it takes where no end is said. Left out: 60 |
| `item` | `title`, and if you like `text`, `place`, `page` and `cancelled`, which leaves it there struck out |
| `days` | how far back it goes. Left out: 90 |
| `of` | the model, or how to read it when more comes along: `(these) => shift.list({ ...these, with: { team: true } })` |

A record without a begin stands in no calendar. At most 2,000 events are shown, the earliest first.

## When it is there

Calendar apps ask when they like. Apple lets people choose, others come every few hours or once a day, and nobody can hurry them. So what is urgent needs a message too: `sawhorse docs messages`. Google and Outlook read the address from outside: they find it once your project is live, not while it runs on your machine.
