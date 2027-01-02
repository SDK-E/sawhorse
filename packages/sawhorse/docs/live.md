# Live

Deploy from your computer to an address of its own, on any server.

```
pnpm sawhorse ship root@203.0.113.7 shop.example
```

You need a server that you reach with `ssh` and that has Docker, and a name that leads to it. The rest is made there: a PostgreSQL, the certificate for `https`, a copy of the data each night. After a restart of the server all of it runs again. The next time, `pnpm sawhorse ship` is enough.

The first time it writes `.env.live`: the settings of the live project, begun with those in `.env`. It stays out of your repository. Before anything is sent, `ship` says all that is missing, such as the key of a model.

| In `.env.live` | |
|---|---|
| `SERVER`, `APP_URL` | where to, as you said it the first time. `SERVER` may be a name from your `~/.ssh/config` |
| `DATABASE_URL` | left out, the PostgreSQL made there. Or one you have elsewhere |
| `PORT` | when something else on that server has the ports 80 and 443: the project then listens on this one, on that machine alone, and you lead the other program to it |
| any other | is given to the project |

While the new version starts, people wait a moment and nobody gets an error. If it doesn't start, you see why, and the version before goes on.

```
pnpm sawhorse ship --back    # the version before; three are kept
pnpm sawhorse ship --yes     # also what can't be taken back in the tables, after a copy of the data
```

`--back` changes the program and leaves the data as it is. What can't be taken back in the tables is told first, and nothing is done: `sawhorse docs models`.

Should something be otherwise on the server, such as a limit for the memory, write it in Docker's own words into `compose.override.yaml` beside your `package.json`. It goes along, and wins over what `ship` writes:

```yaml
services:
  shop: # the name of your project
    mem_limit: 1g
```

Several projects can share a server. On it, each has a folder `~/sawhorse/<name>`, with `compose.yaml` and the copies of seven nights in `save`. To see what it says: `docker logs -f shop`. To bring a copy back, as the project `shop`:

```
docker stop shop
docker exec shop-save-1 pg_restore --clean --if-exists -h db -U postgres -d project /save/Thu.dump
docker start shop
```

These copies are on the same machine as the data. Fetch them now and then: `scp root@203.0.113.7:sawhorse/shop/save/*.dump .` Files that people send need a place of their own, `place` in the configuration: `sawhorse docs files`. A folder there, such as `/data/files`, is kept in `~/sawhorse/<name>/files`.

## Anywhere else

```
pnpm sawhorse doctor     # what is still missing
pnpm build               # makes dist
DATABASE_URL=postgres://… ANTHROPIC_API_KEY=… node dist/server.js
```

`dist` holds all it needs; nothing is installed there. It has a Dockerfile: `docker build dist`. Its address `/healthz` says whether it is well, and in `built` when it was made: so you see which version answers.

| Setting | |
|---|---|
| `DATABASE_URL` | `postgres://user:password@host/name`, PostgreSQL 17 or newer. Or `file:data`: PostgreSQL inside the program, for one program on one machine; it takes about 350 MB of memory more, and the folder must outlive the container |
| `PORT` | 3000 if left out |
| `ONLY` | `pages` or `work`, for programs apart: below. Left out, one program does all |
| `APP_URL` | `https://your-address`, for signing in behind another server and for the links in messages |
| the key of each maker | without it the project doesn't start |
| `MODEL` | another model than in the configuration, of the same maker, for every agent that names none. `MODEL=stand-in` needs no key: to try the built project |

The tables are made and brought up to date when it starts. What can't be taken back waits for you: `node dist/server.js migrate` shows it, `migrate --yes` does it. See `sawhorse docs models`.

Several projects can stand on one PostgreSQL, each with a database and an account of its own: `create role shop login createrole password '…'`, then `create database shop owner shop`. The project makes one more role, `app_` and a number, that its own code runs as. An account without `createrole` may not do that; the project then stops at its first start with the two lines an administrator runs once. Whoever moves the data to another server makes that role there first.

`pnpm build` empties `dist` first: a program that runs from it then has no pages any more. Build elsewhere, or start it again after.

Run it as often as you like on one PostgreSQL: the programs share the work. When one dies, the others take over what it was doing after about four seconds, or eleven when its whole machine went silent, and nothing that was written down is done again. Should it come back, what it still says counts for nothing.

## What it does next

```
$ pnpm sawhorse live
  What comes next, Europe/Paris
    3 Jan 2027, 03:00  tidy-photos
    4 Jan 2027, 09:00  tell-the-member and 12 more

  What went wrong in the last 7 days, Europe/Paris
    2 Jan 2027, 08:00  send-report: The mail server didn't answer (call 0198…)
```

What a person was refused, such as a time that is taken, isn't among what went wrong.

`pnpm sawhorse live run tidy-photos` does a job or an action there now, and prints what it gave. What an action takes comes behind it: `live run greet '{ "name": "Ana" }'`. It runs as the project itself, which may see and change everything, so read twice what you begin. Both look at the project of `.env.live`, over `ssh`. Without `ship` it is the same on the server, beside the program that runs: `node server.js live`.

## See what goes wrong

Errors stand in the log of the program, `docker logs` or `journalctl`. To have them come to you, with how long each page and action takes, take the add-on `telemetry`: `sawhorse docs telemetry`.

## What every answer says

A browser is told to open the project only over `https` from now on, to trust no file to be something else than it says, and to show no page of it in a frame of another site: there a press could mean something other than it seems. A page that is made to stand elsewhere, such as a chat in the corner of a shop, is named in the configuration, with its whole address. All below it may too:

```ts
// sawhorse.config.ts
import { config } from "sawhorse";

export default config({ frames: ["/box"] });
```

An answer that says one of these itself, in an add-on, keeps its own word. More than 1 MB at once is refused everywhere but where files come in, and where an add-on says so with `maxSize`.

## Pages and work apart

What somebody waits for goes first: what they pressed, what their page asks, and all it calls. What happens by itself (jobs, listeners, webhooks, workflows, and what an action begins with `start`) stands behind it and never takes more than half of the places, so ten thousand notices on their way keep nobody waiting.

A job that calculates for a long time lets nobody else in its program have a turn: a page waits until it is over. Start the same `dist` twice then, and more often if you like:

```
ONLY=pages node dist/server.js     # what somebody waits for: pages, actions, agents and their tools
ONLY=work node dist/server.js      # what happens by itself: jobs, listeners, webhooks, workflows
```

What one of them calls stays on its side, except that an action which calls or starts a job or a workflow hands it over. So put what is heavy in one of these, not in an action. One side can stop or be renewed while the other goes on: what comes in meanwhile waits. Without a program for the work, no job runs. `/healthz` answers in both.

A program may calculate for five minutes without a pause; then another one believes it is stuck and begins its work again. Cut longer work into `step`s with something to wait for in between.

Guests may use the agents too, and that costs money. `limit: "30 per hour"` on the agent says how often: `sawhorse docs actions`. `auth: { guests: false }` lets in only who signed in: `sawhorse docs sign-in`. For that somebody has to send the mails with the codes: `mail` in the configuration, `sawhorse docs messages`.

## How long calls are kept

Each call carries the history and the undo of what it changed, so none is ever thrown away. After 30 days they move to a table of their own, and the one everybody works with stays small; history and undo go on working. To let old ones go for good, say when in `sawhorse.config.ts`: `keep: "2 years"`.

## A page that is slow

A question to the database that takes longer than 15 seconds is stopped when somebody waits for it: for a page, or for an action they began. Otherwise a few slow pages keep all lines to the database busy, long after everybody has left. The log says which question it was, and at which address. Mostly the list is long and the model needs an [`index`](models.md). Jobs and workflows take as long as they need. `longest: 60` in `sawhorse.config.ts` gives everybody a minute.
