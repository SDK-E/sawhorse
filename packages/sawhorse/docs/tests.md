# Tests

```
pnpm add -D vitest
pnpm sawhorse test                 # all in tests/, and *.test.ts beside your code. `test beds` only those files, --watch goes on
```

Each file has the whole project to itself, without its pages: signing in, rights, jobs, mails, on a database in memory that begins empty. Nothing leaves, no model costs anything, and nothing has to be set up.

```ts
// tests/beds.test.ts
import { expect, test } from "vitest";
import { person } from "sawhorse/test";
import { addBed } from "../src/actions/add-bed.ts";
import { bookBed } from "../src/actions/book-bed.ts";
import { bed } from "../src/models/bed.ts";

test("nobody books a bed that is taken", async () => {
  const ana = await person("ana@garden.example");
  const bo = await person("bo@garden.example");
  const { id } = await ana.run(addBed, { name: "North" });
  const time = { bed: id, starts: "2027-05-01T10:00:00Z", ends: "2027-05-01T12:00:00Z" };
  await ana.run(bookBed, time);
  await expect(bo.run(bookBed, time)).rejects.toThrow("That time is taken.");
  expect(await bo.run(() => bed.count())).toBe(1); // what Bo sees
});
```

`person(email, ...roles)` signs somebody in as a browser does: the same address is the same person, without one it is a guest, and when the project says `guests: false`, `person()` without an address is refused at once: `await expect(person()).rejects.toThrow("Sign in first.")`. What they do is done with their rights, as in the project.

| | |
|---|---|
| `ana.run(action, input)` | does it, also an agent, and gives what it gave. What fails is thrown |
| `ana.run(() => bed.list())` | any code with models, as this person |
| `ana.start(action, input)` | for what waits for a yes or for a day: gives the call, and `await call.now()` how it stands |
| `ana.answer(true)` | says yes, or no, to all that waits for this person, and gives how many that were |
| `ana.ask("/api/…", body, headers)` | asks an address and gives the answer as `fetch` does, also a refusal: look at `status`. Without `body` it reads. A text goes as it is, so you can sign a webhook |
| `ana.id` | what `who` and `owner` say. After `ana.ask("/api/auth/organization/set-active", { organizationId })` it is `ana@organization`, and so is all Ana does |

Each of them waits until everything that follows from it is done: a listener, a mail, a workflow up to its next pause. So there is nothing to wait for in a test. A job, a listener or a workflow that fails meanwhile throws nowhere: the test says it in one line, `✗ settle failed: …`.

## Days that pass

```ts
import { mails, person, travel } from "sawhorse/test";

await ana.start(rentBed, { bed: id }); // a workflow that sleeps for thirty days
await travel("30 days");
expect(mails().at(-1)).toMatchObject({ to: "ana@garden.example", subject: "Your month is over" });
```

`travel("3 days")` or `travel("2027-03-01T08:00:00Z")` moves the clock of the project and of its database, and what is due by then happens. A job that was missed several times happens once. Time only goes on, and each file begins today. Who signed in is signed out after thirty days without a visit, as in life: after a long journey call `person(…)` with the same address again.

`mails()` has all that left, except the codes for signing in.

## Payments

`pay(ana, url)` from `@sdk-e/sawhorse-money/test` pays on the page that `checkout()` leads to: `sawhorse docs money`.

## Agents

```ts
import { fake, person } from "sawhorse/test";
import { helper } from "../src/agents/helper.ts";

const model = fake(helper, [{ tool: "findBed", input: { sunny: true } }, "North is free."]);
expect((await ana.run(helper, { message: "Is a bed free?" })).text).toBe("North is free.");
expect(model.calls).toHaveLength(2); // what the model got to read
```

`fake` says what the model of this agent answers, one after the other: words, a tool with its input, or a function. The tools are the real ones. Without `fake` the stand-in answers.

Whether a real model answers well is another question: `sawhorse docs evals`. For data to test with, read `sawhorse docs sample-data`.
