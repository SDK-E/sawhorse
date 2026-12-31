# agents

An agent is an action whose steps are thought up while it runs, and kept. A `threadId` is a conversation.

    export const librarian = agent({
      name: "librarian",
      model: "anthropic/claude-sonnet-5-6",
      tools: { findBook },
    });
    const { text } = await context.call(librarian, { message: "Do you have Dune?", threadId: "ana" });

- Tools are core's `tool` and `action`, or agents. `skills({ name, folder: "src/skills" })` is one too.
- `before: ({ who, spent }) => ({ model, tools, may })`: for one thought.
- A model is `"maker/model"` with the maker's AI SDK package, or an object. Several: the next goes on when one fails.
- `useModels({ model, models: { smart: […] }, makers: { local: "http://localhost:11434/v1" } })`: what a project uses.
- `output: z.object(…)` is the form of the answer, `check` a last look.
- `fakeModel` from `/test`. `answerMcp` from `/mcp`: programs use a project, each as its person.
- `mcp("tracker", { url, tools: { find: "read" } })` from `/outside`: tools of another service. `makerTools`: of a maker.
- After a tool or a message with `untrusted: true`, what leaves (`effect: "send"`, or none) asks a person.
- `choices()`: each person allows an agent a tool, or not; `memory: true`: it remembers them. `machine.stop(id, by)`, `machine.steer(id, "In blue.", by)`.
- `budget: { answer: "0.50 USD", day: "2 USD", ask: "admin" }` holds, also for many at once.
