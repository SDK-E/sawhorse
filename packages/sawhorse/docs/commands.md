# Commands

Everything can be done from a terminal, so an AI can check its own work.

| | |
|---|---|
| `sawhorse dev [--port 3000]` | runs the project. A change is there at once; what is wrong is printed and shown in the window |
| `sawhorse list [--json]` | all that was found, with its file |
| `sawhorse make <kind> <name>` | a new file that works. Kinds: agent, tool, action, model, page, job, listener, workflow. `make list boat` writes the model, what one can do with it and a page: add, change and remove work at once. `make part board` copies an example of the kit into `src/parts`, to change as you like: `sawhorse docs parts` |
| `sawhorse run <tool or action> '<json>'` | does it once and prints what it gave |
| `sawhorse chat <agent> "<message>"` | what the agent does, step by step, and its answer. `--thread anna` goes on with a conversation |
| `sawhorse test [words] [--watch]` | the tests. See `sawhorse docs tests` |
| `sawhorse eval [name] [--times 3] [--model …]` | how good your agents are, and what became worse. See `sawhorse docs evals` |
| `sawhorse replay [number] [--times 3] [--model …]` | an answer once more, as the agent is now; no tool does anything. See `sawhorse docs evals` |
| `sawhorse seed [--fresh]` | fills the data you build with, as `src/seed.ts` says. See `sawhorse docs sample-data` |
| `sawhorse console ["<line>"]` | works with your models, actions and agents. See below |
| `sawhorse docs [page or words]` | this documentation |
| `sawhorse tidy [helper] [--write] [--json]` | code that a helper does in one call. See `sawhorse docs helpers` |
| `sawhorse doctor` | what is missing before it can go live |
| `sawhorse ship [<user@server> <address>] [--back] [--yes]` | puts it on a server of yours, or its new version. See `sawhorse docs live` |
| `sawhorse live [run <job or action> '<json>']` | what your live project does next by itself and what went wrong there, or does one thing there now. See `sawhorse docs live` |
| `sawhorse upgrade [version]` | takes the project to the newest version. See `sawhorse docs upgrades` |
| `sawhorse migrate [--yes]` | what your models change in the tables of a live project, before it happens. See `sawhorse docs models` |
| `sawhorse build`, `sawhorse start` | see `sawhorse docs live` |

In a project: `pnpm sawhorse …`. `run` and `chat` use the project that runs in `dev`, or start it for a moment. Both end with an error code when what they did failed, take `--json` for the whole record and `--yes` or `--no` for what waits for a person.

## The console

```
$ pnpm sawhorse console
> plant.list({ where: { ripe: true }, with: { bed: true } })
> north = await bed.create({ name: "North" })
> run(addPlant, { name: "Basil", bed: north.id })
> run(helper, { message: "What is ripe?" })
> ana = await person("ana@garden.example")
> ana.run(() => plant.count())
```

Everything has the name your files give it. What a line is worth is shown, `_` is the last one, and names you give stay until `dev` ends. A line is done as the person the terminal is, with their rights, and all of it is saved or nothing. `asProject(() => …)` sees everything. `run` does an action or an agent, `person` somebody else, `sample` makes records. With a line behind it, `sawhorse console "plant.count()"` does that one and ends, so an AI can look for itself. It only works while you develop, and only from the terminal of this computer.

## The window

`http://localhost:3000/_dev`, only while you develop and only on your own computer: it can read every record, so another computer is refused, and a built project has none of it.

- On the left stands everything that was found, by folder. The + beside a folder says what to write there.
- An action, a workflow or an agent has a form to try it, and its last calls. A model shows its records, whoever they belong to.
- Every call shows up while it happens: what it was given, each step on a line of time, each thought with its model and cost, and what it gave. What waits for a yes can be answered there.
- What is missing, and each mail that would have been sent, stands at the top.
- As long as a project has no first page, the window stands at `/`.
