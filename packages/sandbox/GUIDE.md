# sandbox

A closed room in which an agent runs Python, JavaScript and shell commands, for calculating and for work on files. An add-on for `sawhorse`, 0.80.1 or newer.

    pnpm add @sdk-e/sawhorse-sandbox

pnpm asks about the scripts of two packages for rare archives. Say no, in `pnpm-workspace.yaml`:

    allowBuilds:
      "@mongodb-js/zstd": false
      node-liblzma: false

    // src/agents/analyst.ts
    import { sandbox } from "@sdk-e/sawhorse-sandbox";
    import { agent } from "sawhorse";

    export const analyst = agent({
      name: "analyst",
      instructions: "Answer from the files you are given. Calculate with code, never in your head.",
      tools: [sandbox()],
    });

- Each answer has a room of its own. What the agent writes there stays until the answer is done, then it is gone.
- It brings in files by their id, only those the person may have, and keeps what it names for them: those become files of the project.
- There are bash with `awk`, `sed`, `grep`, `jq` and `sqlite3`, Python with its standard library, and JavaScript. Nothing can be installed.
- `seconds: 30` for one command, `memory: 1024` megabytes, `rooms: 4` at once. More answers wait.
- What comes out counts as a stranger's words, because a file may hold some: what the agent then sends out waits for a person.

In your own code, a room for one command:

    const { output, files } = await runCode({ command: "sort names.txt > sorted.txt", files: { "names.txt": names }, keep: ["sorted.txt"] });

## What code inside can't reach

- The network: no address, not this computer either, no names of computers.
- Files: nothing of the computer or of your project. There is only `/work`, in memory.
- Your keys: the environment is empty. Other projects, the database, other rooms: nothing leads there.
- Programs of the computer: none can be started, ended or looked into.

Two walls stand there. The shell, Python and JavaScript inside are made for this and know no computer. They run in a process of their own in which Node refuses files, programs and addresses. `tests/walls.test.ts` tries the ways out.

It isn't a computer of its own. A fault in Node and in the inner wall together would open it, and it shares the processor. For code of strangers who mean harm, run the whole project in a container too.
