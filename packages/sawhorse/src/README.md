# Where things are

A project is a few folders of files. This package finds what is in them and runs it.

| You want to know                                                  | Read                                             |
| ----------------------------------------------------------------- | ------------------------------------------------ |
| which commands there are                                          | `cli.ts`, and `commands/` with one file for each |
| how the files of a project are found and checked                  | `find.ts`, `load.ts`, `project.ts`               |
| what `sawhorse dev` does                                          | `commands/dev.ts`                                |
| what `sawhorse build` writes, and how that runs                   | `commands/build.ts`, `run.ts`                    |
| how code of the server stays out of the browser                   | `vite.ts`                                        |
| how a page is drawn on the server, and what the browser does then | `html.ts`, `draw.tsx`, `page.tsx`, `client.tsx`  |
| how languages work                                                | `words.ts`, `say.ts`, `language.tsx`             |
| how an add-on joins a project                                     | `add-ons.ts`                                     |
| what tests, sample data, the console and shipping are made of     | `develop/`                                       |
| what a project may import                                         | `index.ts`, `react.ts`, `test.ts`, `mcp.ts`      |

Much lies in packages of its own: `core` has models, actions and the record of every call, `agents` the agents, `screens` the parts of pages and the window, `people` signing in, `messages` and `files` what they are called.
