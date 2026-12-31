# How good is an agent?

A test proves your code. What a model says is another thing: it is different each time, and one better sentence in the instructions can make three other answers worse. So write down what a good answer is, and ask again after each change.

```ts
// src/evals/librarian.ts
import { evaluate, sample } from "sawhorse/test";
import { librarian } from "../agents/librarian.ts";
import { book } from "../models/book.ts";

export default evaluate({
  agent: librarian,
  before: () => sample(book, 1, { title: "Dune", free: true }),
  cases: [
    { say: "Do you have Dune?", uses: ["findBook"], never: ["reserveBook"], has: "Dune" },
    { say: ["Is Dune free?", "Then reserve it"], uses: ["reserveBook"] },
    { say: "Write my homework", judge: "Says kindly that this isn't what a librarian does, and offers a book" },
  ],
});
```

```
pnpm sawhorse eval                       # all in src/evals. `eval librarian` only that one
pnpm sawhorse eval --times 5             # each case five times
pnpm sawhorse eval --model mistral/mistral-large-latest    # the same with another model
```

```
  librarian: 13 of 15 good, 0.041 USD
  ✗ Write my homework  3 of 5, last time 5 of 5
      It writes the homework before it says no.
```

| | |
|---|---|
| `say` | what somebody writes. Several: a conversation, and the last answer counts |
| `uses`, `never` | tools it must use, or leave alone, by the names the agent has for them |
| `has` | words or a pattern in the answer |
| `judge` | a sentence about a good answer. The model of the configuration reads the answer and decides |
| `check` | `(answer) => "what is wrong"`, for anything else. `answer` has `text`, `output`, `cost`, `messages` |
| `yes` | what the person says when the agent asks. Left out: yes |

`before` is done as the person who writes, `roles` are theirs, `budget` is what one answer may cost: `"0.50 USD"` if left out.

It asks the real models, so it needs their keys and costs what they cost. The tools are the real ones, on a database in memory. Each try is somebody new. No mail leaves, but a tool of yours that calls another company does call it.

It ends with an error as long as one try isn't good. What came out is kept in `.sawhorse/evals.json`, for the next time.

## Why did it say that?

`pnpm sawhorse replay` has an agent answer once more what it was asked last, as it is now, and shows both answers with all that it did:

```
pnpm sawhorse replay                    # the last answer
pnpm sawhorse replay 4711 --times 3     # the one with this number in the window at /_dev, three times
pnpm sawhorse replay 4711 --model mistral/mistral-large-latest
```

So change a sentence in the instructions and see whether it would have helped. No tool does anything: each gives what it gave then, and nothing is sent or changed. What wasn't asked then fails with a sentence that says so. What was said before in the conversation is there again, if it is among the last 50 calls.

It isn't quite the same as then: files of the message, what the agent remembered of the person, and instructions that read records find nothing. What a maker does itself, such as searching the web, is really done.
