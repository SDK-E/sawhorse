# {{title}}

Made with Sawhorse. Put a file in its folder and it works; nothing is registered.

- `src/models` what is remembered · `src/actions` what pages and programs can do · `src/pages` what people see, the path is the address, `.tsx` or `.md` · `src/agents` who thinks · `src/tools` what only an agent can do · `src/jobs` what runs at a time · `src/listeners` what happens after a change · `src/workflows` what takes days · `src/webhooks` where companies call.
- Read before you write: `pnpm sawhorse docs models` (also: actions, pages, helpers, parts, agents, tools, jobs, programs, sign-in, messages, tests, sample-data, commands, live), or `node_modules/sawhorse/docs`.
- Look for a helper before you write one: `pnpm sawhorse docs helpers` has them all with an example each, `pnpm sawhorse tidy` says where your code does by hand what one of them does.
- `pnpm dev` runs it. `pnpm sawhorse list` shows all that was found, `pnpm sawhorse run <name> '{"…":"…"}'` does one thing once, `pnpm sawhorse chat <agent> "…"` talks to an agent. What happened and every record stands at `http://localhost:3000/_dev`. `pnpm sawhorse seed` fills it with sample data, as `src/seed.ts` says.
- Before you say it is done: `pnpm check`, `pnpm test` and `pnpm build`. A test stands in `tests/` and asks as a person: `await ana.run(addTask, { … })`.
