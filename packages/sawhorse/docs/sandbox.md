# Code in a closed room

An agent that calculates in its head gets sums wrong. With this tool it writes a few lines of Python, JavaScript or shell, runs them in a closed room, and reads what comes out. It works the same way on files: a spreadsheet with a hundred thousand lines never has to pass through a model.

```
pnpm add @sdk-e/sawhorse-sandbox
```

pnpm asks about the scripts of two packages for rare archives. Say no, in `pnpm-workspace.yaml`: `allowBuilds: { "@mongodb-js/zstd": false, node-liblzma: false }`. A new project says so already.

```ts
// src/agents/analyst.ts
import { sandbox } from "@sdk-e/sawhorse-sandbox";
import { agent } from "sawhorse";

export const analyst = agent({
  name: "analyst",
  instructions: "Answer from the files you are given. Calculate with code, never in your head.",
  tools: [sandbox()],
});
```

Nothing has to be installed or rented for it: no containers, no account anywhere. A room opens in about half a second, in a process beside your project.

- Each answer has a room of its own. What the agent writes there stays until the answer is done, so it can go on in steps. Then it is gone.
- It brings files in by their id, and only those the person who asks may have. What it names in `keep` becomes a file of the project, which belongs to that person.
- Inside are bash with `awk`, `sed`, `grep`, `sort`, `jq` and `sqlite3`, Python with its standard library, and JavaScript. Nothing can be installed, so there is no pandas. Most sums over tables go well with `csv` and `sqlite3`.
- `sandbox({ seconds: 30, memory: 1024, rooms: 4 })` are the limits if you leave them out: for one command, in megabytes, and how many rooms are open at once. When all are taken, the next answer waits.
- What comes out counts as strangers' text, because a file may hold some. What the agent wants to send out afterwards waits for a person (`sawhorse docs tools`).

## In your own code

```ts
import { runCode } from "@sdk-e/sawhorse-sandbox";

const { output, errors, code, files } = await runCode({
  command: "sort -u names.txt | tee sorted.txt | wc -l",
  files: { "names.txt": names },
  keep: ["sorted.txt"],
});
```

`code` is 0 when all went well. `files` holds what you asked to keep, as bytes.

## What code inside can't reach

- The network: no address, not this computer either, no names of computers.
- Files: nothing of the computer or of your project. There is only `/work`, in memory.
- Your keys: the environment is empty. Other projects, the database, other rooms: nothing leads there.
- Programs of the computer: none can be started, ended or looked into.

Two walls stand there. The shell, Python and JavaScript inside are made for this and know no computer. They run in a process of their own in which Node refuses files, programs and addresses. `tests/walls.test.ts` tries the ways out.

It isn't a computer of its own. A fault in Node and in the inner wall together would open it, and it shares the processor. For code of strangers who mean harm, run the whole project in a container too.
