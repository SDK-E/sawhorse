# calendar-feeds

People follow what stands in a project in the calendar app they use every day, and it stays up to date by itself. An add-on for `sawhorse`.

    pnpm add @sdk-e/sawhorse-calendar-feeds

    // src/calendars.ts
    export const shifts = calendarFeed({
      name: "shifts",
      title: "My shifts",
      of: shift,
      from: "start",
      to: "end",
      item: ({ id, place }) => ({ title: "Shift", place, page: `/shifts/${id}` }),
    });

    // sawhorse.config.ts
    addOns: [calendarFeeds({ feeds: [shifts] })],

- `<CalendarLink feed="shifts" mine />` from `@sdk-e/sawhorse-calendar-feeds/react` is the button: Apple, Google, Outlook, or the address to copy.
- `mine` gives each person a secret address of their own. It shows what they may read now, and ends when they make a new one, leave or are locked out.
- Without `mine` everybody gets the same one, `/api/calendar-feeds/shifts.ics`, with only what a guest may read.
- `/api/calendar-feeds/shifts/<id>.ics` is one event, to put into a calendar once.
- A field of `field.date()` makes whole days, `to` is then the last one. Without an end it takes `minutes`, or 60.
- `item` may give `cancelled: true`: it stays there, struck out. `text` is what stands below.
- More comes along with `of: (these) => shift.list({ ...these, with: { team: true } })`.
- It goes back 90 days, or `days`, and shows 2,000 events.
- The apps ask when they like: some every hour, some once a day. What is urgent needs a message.

All of it: `pnpm sawhorse docs calendar-feeds`.
