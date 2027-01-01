# Forms without robots

A form that anybody may send is found by programs within days, and they fill it by the thousand. The usual answers cost the people who write to you: puzzles with traffic lights, or another company that watches them. Here the browser of whoever presses the button works for a moment instead. One person doesn't notice. Whoever sends ten thousand forms pays for each of them.

```
pnpm add @sdk-e/sawhorse-no-robots
```

```ts
// sawhorse.config.ts
import { noRobots } from "@sdk-e/sawhorse-no-robots";
import { config } from "sawhorse";
import { contactUs } from "./src/actions/contact-us.ts";

export default config({ addOns: [noRobots({ forms: [contactUs] })] });
```

That is all. The action stays as it is, and so does the page: `ActionForm`, a button with `useAction`, and `Chat` do the work when it is asked for, and then send the same again. `forms` takes the actions that guests send, and agents they may write to, for each answer of an agent costs money.

## Who works, and for how long

Only guests. Whoever signed in goes straight through, and so does a program with a key.

A laptop takes about a third of a second, an older phone about two. What was done counts once, for that one form, and within five minutes. Nothing is kept about anybody, and nothing goes to another company.

When more than `usual` of a form are asked for within ten minutes, the work grows with them, up to sixteen times. Left out it is 100. Say more where that is an ordinary day: `noRobots({ forms: [signUp], usual: 1000 })`.

## What it doesn't stop

A program that drives a real browser does the same work as a person, and people who are paid to fill forms are people. It makes a thousand forms slow and dear, no more. Two things belong beside it:

- a [`limit`](actions.md) on the action, `limit: "5 per hour"`, which counts by the address a guest comes from
- somebody who reads what comes in before others see it

## From a program of your own

Without the page an answer comes with 428, the code `no_robots.work`, and in `details` the task, in the form of [ALTCHA's library](https://github.com/altcha-org/altcha-lib). Solve it with that, and send the same again with the header `no-robots`: the JSON of `{ challenge, solution }`, in base64. Better give that program a [key](sign-in.md), and nobody asks it.

A browser does this kind of work only on a page with `https://`, and on `localhost`.
