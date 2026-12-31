import { createHash } from "node:crypto";
import { asProject, storage } from "sawhorse";
import { receivedFile, receivedMail } from "./models.ts";
import { readMail, type Read, type Reading } from "./read.ts";

/** Endings of files that run something when they are opened. */
const PROGRAMS =
  "ade adp apk app bat chm cmd com cpl dll dmg exe hta html htm svg ins isp iso jar js jse lnk mde msc msi msix msp mst nsh pif ps1 scr sct shb sys vb vbe vbs vhd vxd wsc wsf wsh xhtml".split(
    " ",
  );

let how: Reading = { home: "", server: "", refused: PROGRAMS };
/** One program is one project, and that says once how its mails are read. */
export const readingWith = (more: {
  home: string;
  server: string;
  refused?: readonly string[] | undefined;
}): void => {
  how = { ...how, ...more, refused: more.refused ?? PROGRAMS };
};

const unreadable = (raw: Uint8Array): Read => ({
  kind: "unreadable",
  from: "",
  name: "",
  replyTo: "",
  proved: false,
  to: [],
  subject: "",
  text: "",
  whole: "",
  number: "",
  answers: [],
  left: [],
  files: [],
  sent: new Date().toISOString(),
  mark: createHash("sha256").update(raw).digest("base64url"),
});

/**
 * Keeps a mail as it came over the line, with all its lines on top, and says what became of it. The same mail is kept
 * once. Works inside `execute`: for a mail company that calls a webhook of yours, or a folder of old mails.
 */
export async function takeMail(
  raw: Uint8Array | string,
  to?: string,
): Promise<{ id: string; kind: string; new: boolean }> {
  const bytes = typeof raw === "string" ? new TextEncoder().encode(raw) : raw;
  const { files, ...mail } = await readMail(bytes, { ...how, to }).catch(() => unreadable(bytes));
  return asProject(async () => {
    const [known] = await receivedMail.list({ where: { mark: mail.mark }, limit: 1 });
    if (known) return { id: known.id, kind: known.kind, new: false };
    const { id, kind } = await receivedMail.create(mail);
    for (const { name, content, inline } of files) {
      const file = await storage.put(name, content);
      await receivedFile.create({ mail: id, file: file.id, name, inline });
    }
    return { id, kind, new: true };
  });
}
