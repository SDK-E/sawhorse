# files

Files that belong to records. A file is a record itself (`stored-file`: name, size, type), its content lies in a folder or on S3.

Projects get this through `sawhorse`. A field of a model or of an input takes one, and `ActionForm` draws it:

    fields: { title: field.text(), photo: field.image().optional(), contract: field.file().optional() }

- The field holds the file's `id`, and `/api/files/<id>` is its address.
- Whoever may read the record may have the file, nobody else, not even with the address. Without a record it is only its owner's. PostgreSQL decides, by the model's rules.
- `?width=640` behind it gives a smaller picture, upright and without the place it was taken. `<Picture file={tool.photo} alt="…" width={400} />` from `/react` asks for what fits the screen.
- An upload goes on where it was: after a lost connection or a restart, or when the same file is chosen again. 100 MB at most, `maxSize` changes that.
- The bytes say what it is, not the name. A page may show pictures, sound, films and PDF. All else, SVG and HTML too, is only downloaded.
- Many files of one record: a model of their own, with a `field.link` to it.

In an action, job or workflow:

    const file = await storage.put("invoice.pdf", bytes);        // a job says whose: { owner }
    await invoice.change(id, { paper: file.id });
    const { name, content } = await storage.get(file.id);        // await content.text(), .bytes(); { start, end } for a part
    await storage.remove(file.id);                               // leaves the record, or takes it along when it needs one

- A file that no record has had for 30 days goes: `undo` still finds it. One from `storage.put` stays until a record had it. After `forget`, its content goes the next night.

`fields` from `/react`, draws them (`<FieldKinds>`). By hand: `await sendFile(file, { onProgress })`.

Alone:

    const files = createFiles({ machine, models: () => models, place: "data/files" });
    await machine.apply([...models, ...files.models, ...files.actions]);   // and give the actions to `find`
    await files.guard();                                                   // after each apply
    await files.handler(request, { who });                                 // everything under /api/files

- S3: `place: { bucket, endpoint, region, credentials }`, as Amazon's own library takes them. Keep the bucket private.
- Several programs may share one place.
