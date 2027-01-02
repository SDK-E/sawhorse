# Actions

What can be done, by a page, by another program and by an agent. One file in `src/actions`. Each has an address that anybody can call who has the `roles`; what only your own code may start is a tool: `sawhorse docs tools`.

```ts
// src/actions/quote-delivery.ts
import { action, z } from "sawhorse";

export const quoteDelivery = action({
  name: "quote-delivery",
  description: "Says what a delivery costs",
  effect: "read",
  inputSchema: z.object({ kilometres: z.number().positive(), express: z.boolean().default(false) }),
  execute: ({ kilometres, express }) => ({ cents: Math.round(300 + kilometres * 45) * (express ? 2 : 1) }),
});
```

It has an address at once: `POST /api/actions/quote-delivery` with the input as JSON. The answer is the call: `{ "id", "status": "done", "output": … }`. Status `waiting` means that a person has to say yes first. What goes wrong answers with its own status and `{ "error": { "code", "message" } }`. An `idempotency-key` header makes sure that something sent twice happens once.

**An address one only reads.** With `effect: "read"` it answers a plain GET as well, with nothing around what it gave: `GET /api/actions/quote-delivery?kilometres=12&express=true` gives `{ "cents": 1680 }`.

**The same fields and some more.** Another action may begin with them: `inputSchema: quoteDelivery.inputSchema.extend({ name: z.string() })`, also with those of an action made from a model, `createBooking.inputSchema`.

From a page: `useAction(quoteDelivery)` for a button, `<ActionForm>` for a whole form. See `sawhorse docs pages`.

`needsApproval`, `retries` and `effect` are those of a tool: `sawhorse docs tools`.

`title: "Set the last day to collect"` is what people read on its button, its form and where they say yes. Left out, it comes from the name: `mark-ready` is "Mark ready". The name stays what programs and agents call it by. `list-`, `get-`, `create-`, `change-` and `remove-` with the name of a model are taken by the model.

## Who, and how often

```ts
roles: ["keeper"],       // only somebody with this role. ["user"] is everybody who signed in. Left out: guests too
limit: "20 per hour",    // or "5 per minute", "100 per day". More than that gets 429
```

`limit` counts for each person, and for all guests of one address together, because a new cookie costs nothing. Put it on what can be guessed (a code to join), what costs money (an agent) and what reaches others. A class or an office shares one address: leave room for them.

What isn't one person and one action has its limit inside: `await ensureLimit(`code for ${phone}`, "3 per hour")`. It counts once for each call, also when the action fails afterwards. Put it first.

`roles`, `limit`, the `schedule` of a job and the `instructions` of an agent may also be a function: `limit: () => settings.limit`. It is asked each time, so what it gives may change while the project runs. It answers at once, without `await`. A job moves to its new time within seconds; words that are no time leave it where it is.

## Data

Records of your own: `sawhorse docs models`. What doesn't change goes in a file of the project: `import seeds from "../../data/seeds.json" with { type: "json" };`. It is built in.

## Many steps

The second argument of `execute`:

| | |
|---|---|
| `step(name, work)` | does it once and remembers what it gave, also after a crash |
| `call(action, input)` | another action or agent, once, as a call of its own |
| `sleep(name, ms)` | waits hours or months, without a program that waits |
| `approval(name, show)` | waits for a person's yes or no |
| `tell(news)` | shows something at once to who is looking |
| `id` | the number of this call: what `undo` takes |
| `who`, `key`, `signal` | who asks; the key for outside companies; ends when the program stops |

```ts
execute: async ({ order }, { step, sleep, approval, call }) => {
  const offer = await step("offer", () => askSupplier(order));
  if (offer.price > 500 && !(await approval("price", offer))) return { ordered: false };
  await sleep("cooling-off", 14 * 86_400_000);
  return call(placeOrder, offer);
},
```

After each pause `execute` begins again from the top, and what was done is known then. So whatever reaches outside or is random belongs in a `step`. The name of a step is used once in an action.

Two calls of the same action need names, or the second counts as the first: `call(saveLine, two, "second")`. With other input and no name it says so.

`call`, `step`, `sleep` and `approval` throw to pause. So a `catch` around them passes on whatever isn't an error of the action itself:

```ts
const text = await call(writer, { about }).catch((error) => {
  if (!SawhorseError.is(error)) throw error; // it waits, and comes back later
  return "Written by hand.";
});
```

**All or nothing.** What `execute` writes is saved together when it ends, and when it throws nothing was written. Two at once can't both win: `change(id, values, where)` in `sawhorse docs models`. Where several records decide, such as the last seat of a trip, `await lock(`seats of ${trip}`)` first: for the same name they go one after the other, and each sees what the one before it saved.

## Errors

`ensure(seat.isFree, "That seat is taken.")` refuses in one line, and `ensureFound`, `ensureAllowed` and `ensureValid` do so for what isn't there, isn't allowed or was typed wrong: `sawhorse docs helpers`. In full, `throw new SawhorseError("conflict", "That seat is taken.")` sends these words to who asked: a page shows them, the API answers with them, an agent reads them. Any other error is yours to repair and not theirs to read: live, who asked hears only that something went wrong, and the server's output has the error with the number of the call. While you develop its own words are shown. `details: [{ path: ["seat"], message: "Taken." }]` puts them at a field of the form. Codes: `invalid_input`, `not_found`, `conflict`, `forbidden`, `limit_reached`.
