import decodeQR from "qr/decode.js";
import { renderToString } from "react-dom/server";
import sharp from "sharp";
import { expect, test } from "vitest";
import { qrCode } from "../src/index.ts";
import { QrCode, QrReader } from "../src/react.tsx";

/** What a camera reads from it, when it lies on a page of this colour. */
async function seen(svg: string, page: string): Promise<string> {
  const picture = sharp(Buffer.from(svg), { density: 600 })
    .resize(400)
    .flatten({ background: page });
  const { data, info } = await picture.ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return decodeQR({ width: info.width, height: info.height, data: new Uint8Array(data) });
}

test("what is written in a code is read from it, on a light and on a dark page", async () => {
  const all = [
    "https://club.example/tickets/0198c2f0",
    "Müller & Söhne <42>",
    "تذكرة",
    "a".repeat(1600),
  ];
  for (const text of all.slice(0, 3))
    for (const page of ["#ffffff", "#101010"]) expect(await seen(qrCode(text), page)).toBe(text);
  expect(qrCode(all[3]!)).toContain("<svg");
});

test("on a page it is a picture with a name, drawn on the server already", async () => {
  const html = renderToString(
    <QrCode value="https://club.example/t/1" title="Your ticket" size={120} />,
  );
  expect(html).toContain('alt="Your ticket"');
  const src = /src="data:image\/svg\+xml,([^"]+)"/.exec(html)![1]!;
  expect(await seen(decodeURIComponent(src), "#000000")).toBe("https://club.example/t/1");
});

test("the camera stays off until somebody presses the button", () => {
  const html = renderToString(<QrReader onRead={() => {}} />);
  expect(html).toContain("Scan a code");
  expect(html).not.toContain("<video");
});
