# meaning

A small free model inside your project that says what texts mean, in more than a hundred languages. For a search that understands:

    pnpm add @sdk-e/sawhorse-search @sdk-e/sawhorse-meaning

    // sawhorse.config.ts
    import { meaning } from "@sdk-e/sawhorse-meaning";
    import { search } from "@sdk-e/sawhorse-search";

    addOns: [search({ meaning: meaning() })],

- It is an embedding model as the AI SDK knows them, so `embed` and `embedMany` of `ai` take it too.
- No key, no costs, and no text leaves the server. It takes about 330 MB of memory, and reads some thirty pages a second.
- The model, 160 MB, is fetched from Hugging Face when it is needed first, and kept in `.cache/sawhorse` in the home folder. In a container put `folder` on a volume, or bring the three files along: `meaning({ folder: "models" })`.
- `threads` says how many processors it may use, half of them if left out.
- It runs on Linux with glibc, macOS and Windows, not on Alpine.

pnpm asks about a script of `onnxruntime-node`. It fetches what only graphics cards need, so say no, in `pnpm-workspace.yaml`:

    allowBuilds:
      onnxruntime-node: false
