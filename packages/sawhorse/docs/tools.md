# Tools

What an agent can do. One file in `src/tools`; then give it to an agent.

```ts
// src/tools/find-book.ts
import { tool, z } from "sawhorse";

export const findBook = tool({
  name: "find-book",
  description: "Finds books by their title. Use it before you say whether we have one.",
  inputSchema: z.object({ title: z.string().describe("A part of it is enough") }),
  execute: async ({ title }) => {
    const answer = await fetch(`https://openlibrary.org/search.json?limit=5&title=${encodeURIComponent(title)}`);
    return (await answer.json()).docs.map((book: { title: string }) => book.title);
  },
});
```

The model reads `description` and the schema: say there when to use it. `execute` gets the checked input. What it gives back must be something JSON can hold.

Nobody outside can start a tool: only an agent, and your own code with `context.call(pay, { … })`. So what must never have an address of its own, such as a payment, is a tool. What a page or another program may start too is an action, written the same way in `src/actions`; an agent can have both.

Try it alone: `pnpm sawhorse run find-book '{"title":"Dune"}'`.

## Ask a person first

```ts
// src/tools/reserve-book.ts
import { tool, z } from "sawhorse";

export const reserveBook = tool({
  name: "reserve-book",
  description: "Keeps a book at the desk for a week",
  inputSchema: z.object({ title: z.string(), copies: z.int().default(1) }),
  needsApproval: true, // or only then: ({ copies }) => copies > 5
  execute: ({ title }) => ({ reserved: title }),
});
```

The agent stops, `<Chat>` shows what it wants to do with two buttons, and it goes on after the answer, also when that comes days later and the program was restarted. In the terminal, `--yes` and `--no` answer. The person who asked is the one who answers. `needsApproval: "admin"` asks somebody with that role instead: `sawhorse docs sign-in`. When the answer is no, the agent is told so.

## What strangers wrote

A mail, a page of the web, a review: somebody may have hidden an order in it. Say so, and no such order gets anywhere:

```ts
export const readMail = tool({
  name: "read-mail",
  effect: "read",
  untrusted: true,
  // …
});
```

From the moment an agent has read it, every tool that says `effect: "send"`, or doesn't say what it does, asks a person first, with what it was given. That holds for the rest of the conversation, and in every other agent this one asks. Tools with `"read"` and `"write"` go on without a question. A tool that opens an address the model chose is `"send"`: a secret can leave in an address. Where it hangs on the input, `leaves` decides:

```ts
export const lookUp = tool({
  name: "look-up",
  effect: "read",
  untrusted: true,
  leaves: ({ word }) => word.length > 30, // a word is no secret, a long text may hold one
  // …
});
```

- When you pass such a text yourself: `context.call(clerk, { message: letter, untrusted: true })`.
- `list-` and `get-` of a model are marked by themselves when anybody can make a record and others read it. `untrusted: false` or `true` in the model says otherwise.
- When nobody asked, as in a job or a webhook, somebody with the role `admin` gets the question.

## Tried again, and never twice

A service whose tools an agent uses, and a paper somebody hands it, count as strangers by themselves.

## Tools of another service

Many services offer their tools ready-made, as MCP. Name those you want, and say what each does:

```ts
// src/agents/planner.ts
import { agent } from "sawhorse";
import { mcp } from "sawhorse/mcp";

const tracker = mcp("tracker", {
  url: "https://tracker.example/mcp",
  headers: () => ({ authorization: `Bearer ${process.env.TRACKER_KEY}` }),
  tools: { search_issues: "read", create_issue: "send" },
});

export const planner = agent({
  name: "planner",
  instructions: "Look for what is open before you add anything.",
  tools: { ...tracker },
});
```

What they do and take is asked of the service, and again every ten minutes. A tool you didn't name stays unseen, also one it adds later. `headers` gets `{ who }`, so each person can have a key of their own. When the service is down, only its tools fail, and the agent says so. An action uses one as well: `await context.call(tracker.search_issues, { q: "door" })`.

The service writes what its tools are for, and the model reads that. So take only services you would give the same access to a person of theirs.

For an account that each person links, as with a calendar, see the add-on `integrations`.

`effect` says what it does to the world: `"read"` changes nothing, `"write"` changes something here, `"send"` leaves the house and can't be taken back. Say it for each tool: one that says nothing is taken for the worst once an agent has read what strangers wrote.

`retries: 3` tries again when it throws. When something leaves the house (a mail, a payment), `effect: "send"` helps: after a crash in the middle it asks a person instead of doing it again. And give the other side the key, the same for each try:

```ts
effect: "send",
execute: ({ to, text }, { key }) => mail.send({ to, text, idempotencyKey: key }),
```

The second argument has more: `who` asks, `step`, `sleep`, `approval`. See `sawhorse docs actions`.
