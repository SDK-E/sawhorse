# Files

A picture of a tool, a contract, a paper that a job writes: a file belongs to a record, and whoever may read the record may have the file.

```ts
// src/models/offer.ts
import { field, model } from "sawhorse";

export const offer = model({
  name: "offer",
  description: "Something a neighbour gives away",
  fields: {
    title: field.text().min(2),
    photo: field.image().optional(),
    manual: field.file().optional(),
  },
  read: "everybody",
  write: "own",
});
```

```ts
// src/actions/add-offer.ts
import { action } from "sawhorse";
import { offer } from "../models/offer.ts";

export const addOffer = action({
  name: "add-offer",
  description: "Gives something away",
  inputSchema: offer.pick("title", "photo", "manual"),
  execute: offer.create,
});
```

```tsx
// src/pages/offers.tsx
import { ActionForm, Page, Table, useList } from "sawhorse/react";
import { addOffer } from "../actions/add-offer.ts";
import { offer } from "../models/offer.ts";

export default function Offers() {
  return (
    <Page title="To give away">
      <Table of={useList(offer)} />
      <ActionForm action={addOffer} />
    </Page>
  );
}
```

The form has a button for each file, and says how much of it has arrived. The table shows a small picture, or a link. `field.image()` takes only pictures, and looks at the bytes, not at the name.

**Several in one field.** `photos: field.list(field.image()).min(1).max(6)` takes as many as you say. People choose several in one press, see them small while they arrive, move one forward and take one out. The table shows the first ones. Whoever may read the record may have all its files, and nobody can put in a file that they can't open themselves. In groups too: `papers: field.list(z.object({ title: field.text(), file: field.file() }))`.

On a page of your own, `await sendFile(file)` from `"sawhorse/react"` sends one and gives its id, for your action.

A field holds the `id` of its file, and `/api/files/<id>` is the address: `<img src={`/api/files/${offer.photo}`} />`. For a picture, let the browser ask for one that fits:

```tsx
import { Picture } from "sawhorse/react";

<Picture file={offer.photo} alt={offer.title} width={400} />;
```

`width` is how wide it is at most on the page. A phone then loads a few kilobytes and not the whole photo, and only when it comes into sight. By hand: `/api/files/<id>?width=400`. The small ones are 160, 320, 640, 960, 1280 and 1920 wide, and you get the next one up. Each is made the first time somebody asks, lies beside its file, goes with it, and whoever may not have the file doesn't get it either. They stand upright, and don't say where the photo was taken. The file itself stays as it came. A GIF stays one, because it moves.

**Pictures inside a text.** A `formatted({ pictures: true })` field of `@sdk-e/sawhorse-editor` lets people choose, paste or drop them. They belong to the record as any other file: whoever may read it sees them, and they go with it. Nobody can write the address of a file there that they may not open. An address in a plain `field.text()` is only letters: nobody gets the file through it, and it is deleted after 30 days when no record names it.

Does each file need more of its own, such as who checked it and when? Then give them a model of their own, with a `field.link("offer")`.

**An id kept as plain text isn't seen.** A file nobody names in a `field.file()` or `field.image()` is removed by the nightly clean-up after 30 days. Before 0.85 a file inside a list or a group wasn't seen either: upgrade before 30 days have passed since the first upload there, and nothing is lost.

**A lost connection.** The upload waits, and goes on where it was. It does so after the server was started again too, and when the page was loaded again and the same file is chosen. The form is sent once all has arrived.

## Who may have it

Whoever may read a record that has the file. Nobody else, also not with the address: PostgreSQL decides by the rules of the model. A file without a record is only its owner's. Nobody can put a file into their record that they couldn't read before.

A page shows pictures, sound, films and PDF. All else is only downloaded, SVG and HTML too, because they could bring a program along.

## In an action, a job or a tool

```ts
// src/jobs/weekly-list.ts
import { asProject, job, notify, storage } from "sawhorse";
import { offer } from "../models/offer.ts";

export const weeklyList = job({
  name: "weekly-list",
  schedule: "every monday at 8:00",
  execute: () =>
    asProject(async () => {
      for (const { id, owner, title, manual } of await offer.list()) {
        if (manual) continue;
        const paper = await storage.put(`${title}.txt`, `${title}: ask me.`, { owner });
        await offer.change(id, { manual: paper.id });
        await notify(owner, { title: `A paper for ${title}`, url: `/api/files/${paper.id}` });
      }
    }),
});
```

| | |
|---|---|
| `storage.put(name, content, { owner })` | keeps a text, bytes or a `Blob`, and gives `{ id, name, size, type }`. It belongs to whoever asked. A job says whose it is |
| `storage.get(id)` | the same with `content`: `await content.text()`, `.bytes()`, `.json()`, or `content.body` as a stream |
| `storage.get(id, { start, end })` | only these bytes, as in `slice`: the middle of a film, or the head of a file that says what it is |
| `storage.remove(id)` | takes it out of its record. When the record can't be without it, the record goes too |

Nothing is thrown away at once: a file that no record has had for 30 days goes in the night, so `undo` still finds it. The files of a person who is forgotten go in the next night. A file from `storage.put` stays until a record had it.

## Where they are

While you develop, in `.sawhorse/files`. Live, you say where:

```ts
// sawhorse.config.ts
import { config } from "sawhorse";

export default config({
  files: {
    place: {
      bucket: "shop",
      endpoint: process.env.S3_ENDPOINT,
      region: process.env.S3_REGION ?? "auto",
      credentials: {
        accessKeyId: process.env.S3_KEY ?? "",
        secretAccessKey: process.env.S3_SECRET ?? "",
      },
    },
  },
});
```

Any company that speaks S3 will do. Keep the bucket private: people get their files from your project, which asks who they are. `place: "/data/files"` is a folder instead, which must outlive the container.

| | |
|---|---|
| `maxSize` | the biggest file, in bytes. 100 MB if left out |
| `maxPerPerson` | how much one person may keep in all, in bytes. As much as they like if left out |
| `limit` | how many one person may send: `"200 per hour"` if left out |

Each may be a function, `maxPerPerson: () => settings.room`. It is asked whenever an upload begins, so what it gives may change while the project runs.

What counts for `maxPerPerson` is every file that belongs to a person, also one that no record has: it goes after 30 days, or at once with `storage.remove(id)`. Whoever has no room left reads so before anything is sent. Files that your own code puts there with `storage.put` count, but are never refused. A guest who throws the cookie away is somebody new. What holds for them is `limit`, because it counts by address.

A server in front of yours may have a limit of its own for what comes in, and hold back what it gets until it has all of it: nginx needs `client_max_body_size 0` and `proxy_request_buffering off`.

**Built on another kind of computer.** What makes pictures smaller is a program for the computer that ran `pnpm build`. Build on a Mac for a server with Linux, and pictures come in the size they were sent in; the server says so once. Then write in `pnpm-workspace.yaml`: `supportedArchitectures: { os: [current, linux], cpu: [current, x64], libc: [glibc] }`, and run `pnpm install`. A build on Linux needs nothing.

## What we tried, and what not

Tried: files that arrive while the server is killed twenty times; a line cut again and again; an upload that begins at one program and goes on at another behind the same address; a folder and an open source S3 server; Chrome on a computer.

Not tried: a phone, and the S3 of Amazon and of Cloudflare themselves. Try yours once before people do.
