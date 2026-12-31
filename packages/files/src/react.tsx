import { Button, type Status } from "@sdk-e/sawhorse-screens";
import { useSay, words, type FieldKind, type FieldProps } from "@sdk-e/sawhorse-screens/live";
import { useEffect, useRef, useState } from "react";
import { WIDTHS } from "./widths.ts";

export interface SendFileOptions {
  /** Only a picture will do. */
  picture?: boolean;
  /** How much has arrived, from 0 to 1. Undefined while there is no connection. */
  onProgress?: (part: number | undefined) => void;
  signal?: AbortSignal;
}

/** Sends a file, and gives its id. Without a connection it waits and goes on, also after the page was loaded again. */
export async function sendFile(file: File, options: SendFileOptions = {}): Promise<string> {
  const { picture, onProgress, signal } = options;
  const { DetailedError, Upload } = await import("tus-js-client");
  return new Promise((done, failed) => {
    const upload = new Upload(file, {
      endpoint: "/api/files",
      // We wait ourselves, for as long as it takes.
      retryDelays: null,
      removeFingerprintOnSuccess: true,
      metadata: { filename: file.name, filetype: file.type, ...(picture && { picture: "yes" }) },
      onProgress: (sent, all) => onProgress?.(sent / all),
      onSuccess: () => done(upload.url!.split("/").at(-1)!),
      onError(error) {
        const said = error instanceof DetailedError ? error.originalResponse : null;
        const status = said?.getStatus() ?? 0;
        // 409 and 423: another request still has it. That passes.
        if (status >= 400 && status < 500 && status !== 409 && status !== 423)
          return failed(new Error(words.say(said!.getBody().trim())));
        onProgress?.(undefined);
        setTimeout(() => signal?.aborted || upload.start(), 2000);
      },
    });
    signal?.addEventListener("abort", () => void upload.abort());
    void upload.findPreviousUploads().then(([before]) => {
      if (before) upload.resumeFromPreviousUpload(before);
      upload.start();
    });
  });
}

export interface PictureProps {
  /** The id of the file, as it stands in the record. */
  file: string;
  /** What is on it, for whoever can't see it. Empty when it only decorates. */
  alt: string;
  /** How wide it is at most on the page. The browser takes the size that fits, also on a phone and on a sharp screen. */
  width?: number;
  onError?: () => void;
}
/** A picture of a record. It is loaded when it comes into sight, and no larger than it needs to be. */
export function Picture({ file, alt, width = 1920, onError }: PictureProps) {
  const at = (size: number) => `/api/files/${file}?width=${size}`;
  return (
    <img
      srcSet={WIDTHS.map((size) => `${at(size)} ${size}w`).join(", ")}
      sizes={`(min-width: ${width}px) ${width}px, 100vw`}
      src={at(Math.min(width, 1280))}
      style={{ maxWidth: `min(100%, ${width}px)`, height: "auto" }}
      loading="lazy"
      {...{ alt, onError }}
    />
  );
}

/** What is there already: a picture, or a link to the file. */
function Shown({ field, value }: Pick<FieldProps, "field" | "value">) {
  const [isOther, setOther] = useState(false);
  if (typeof value !== "string" || !value) return null;
  const at = `/api/files/${value}`;
  if (field.type !== "image" || isOther) return <a href={at}>{field.label}</a>;
  const style = { maxHeight: "6rem", maxWidth: "100%" };
  return (
    <img src={`${at}?width=320`} alt={field.label} style={style} onError={() => setOther(true)} />
  );
}

/** Takes a file in a form. While the file is on its way, `onChange` has a promise of its id, and then the id. */
export function FileField(props: FieldProps) {
  const { field, error, onChange } = props;
  const say = useSay();
  const picture = field.type === "image";
  const [status, setStatus] = useState<Status>();
  const input = useRef<HTMLInputElement>(null);
  const leaving = useRef<AbortController>(null);
  useEffect(() => () => leaving.current?.abort(), []);
  const send = (file: File): void => {
    leaving.current?.abort();
    const { signal } = (leaving.current = new AbortController());
    const onProgress = (part?: number) => {
      const how =
        part === undefined ? say("waits for a connection") : `${Math.floor(part * 100)} %`;
      setStatus({ text: `${file.name}: ${how}`, loading: true });
    };
    const sending = sendFile(file, { picture, onProgress, signal });
    onChange(sending);
    sending.then(
      () => setStatus(undefined),
      ({ message }: Error) => setStatus({ text: message, urgent: true }),
    );
    void sending.catch(() => undefined).then(onChange);
  };
  const says = error ? { text: error, urgent: true } : status;
  // Emptied first, or the browser says nothing when the same file is chosen again.
  const choose = () => Object.assign(input.current!, { value: "" }).click();
  return (
    <div className="s-field">
      <label className="react-aria-Label">
        {field.label}
        <input
          {...{ ref: input, type: "file", hidden: true, ...(picture && { accept: "image/*" }) }}
          onChange={({ target }) => target.files?.[0] && send(target.files[0])}
        />
      </label>
      <Shown {...props} />
      <Button variant="ghost" onPress={choose} status={says}>
        {say(picture ? "Choose a picture" : "Choose a file")}
      </Button>
    </div>
  );
}
const both: FieldKind = { form: FileField, show: Shown, send: sendFile };
/** For `FieldKinds`: how forms and `<Chat>` ask for a file, and how they show one. */
export const fields = { file: both, image: both };
