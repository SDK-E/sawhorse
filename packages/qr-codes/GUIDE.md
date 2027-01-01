# qr-codes

QR codes on pages and papers, and read with the camera of a phone or a laptop. An add-on for `sawhorse`.

    pnpm add @sdk-e/sawhorse-qr-codes

    // sawhorse.config.ts
    addOns: [qrCodes()],

    // a page
    import { QrCode, QrReader } from "@sdk-e/sawhorse-qr-codes/react";

    <QrCode value={`https://club.example/tickets/${ticket.key}`} title="Your ticket" />
    <QrReader onRead={(text) => checkIn.run({ ticket: text })} />

- `<QrCode>` is black on white on every page, also a dark one, and drawn on the server already. `size` is in pixels, 200 if left out. It also stands on a paper of `@sdk-e/sawhorse-pdf`.
- `<QrReader>` opens the camera when somebody presses its button, and closes it after the first code. With `more` it stays on: for a door, or a shelf. The same code counts again once it was away for two seconds.
- Without a camera, or where it isn't allowed, people choose a picture with the code in it.
- `qrCode(text)` on the server gives the code as the text of an SVG.
- Anybody can copy a code, and write one. Put a long random key into it, and let an action decide what it is good for, and whether it was used.
- A browser opens the camera only on a page with `https://`, and on `localhost`.

All of it: `pnpm sawhorse docs qr-codes`.
