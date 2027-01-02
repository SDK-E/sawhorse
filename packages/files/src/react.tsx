import { Button, Column, Row, type Status } from "@sdk-e/sawhorse-screens";
import { useSay, words, type FieldKind, type FieldProps } from "@sdk-e/sawhorse-screens/live";
import { useEffect, useRef, useState, type ReactNode } from "react";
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

/** An id, or a promise of it while the file is on its way. */
type Sent = string | Promise<string>;
type Way = Status & { stop: () => void };
/** What this field sends: how far each one is, and what went wrong with the last. */
function useSends(picture: boolean) {
  const say = useSay();
  const [ways, setWays] = useState<ReadonlyMap<Sent, Way>>(new Map());
  const left = useRef(ways);
  left.current = ways;
  useEffect(() => () => left.current.forEach(({ stop }) => stop()), []);
  const send = (file: File): Promise<string> => {
    const leaving = new AbortController();
    const tell = (said: string, how: Partial<Way> = { loading: true }) =>
      setWays((before) => {
        const good = [...before].filter(([, { urgent }]) => !urgent);
        const way = { text: `${file.name}: ${said}`, stop: () => leaving.abort(), ...how };
        return new Map(good).set(sending, way);
      });
    const onProgress = (part?: number) =>
      tell(part === undefined ? say("waits for a connection") : `${Math.floor(part * 100)} %`);
    const sending = sendFile(file, { picture, onProgress, signal: leaving.signal });
    sending.then(
      () => setWays((before) => new Map([...before].filter(([one]) => one !== sending))),
      ({ message }: Error) => tell(message, { urgent: true }),
    );
    tell("0 %");
    return sending;
  };
  return { ways, send, failed: [...ways.values()].find(({ urgent }) => urgent) };
}

interface ChooseProps extends Pick<FieldProps, "error"> {
  label: string;
  title: string;
  picture: boolean;
  multiple?: boolean;
  status: Status | undefined;
  onFiles: (files: File[]) => void;
}
/** Opens the files of this device. */
function Choose({ label, title, picture, multiple, error, status, onFiles }: ChooseProps) {
  const input = useRef<HTMLInputElement>(null);
  // Emptied first, or the browser says nothing when the same file is chosen again.
  const choose = () => Object.assign(input.current!, { value: "" }).click();
  return (
    <>
      <input
        {...{ ref: input, type: "file", hidden: true, multiple, "aria-label": label }}
        {...(picture && { accept: "image/*" })}
        onChange={({ target }) => onFiles([...target.files!])}
      />
      <Button
        variant="ghost"
        onPress={choose}
        status={error ? { text: error, urgent: true } : status}
      >
        {useSay()(title)}
      </Button>
    </>
  );
}
const Field = ({ label, children }: { label: string; children: ReactNode }) => (
  <div className="s-field" role="group" aria-label={label}>
    <span className="react-aria-Label">{label}</span>
    {children}
  </div>
);

/** Takes a file in a form. While the file is on its way, `onChange` has a promise of its id, and then the id. */
export function FileField(props: FieldProps) {
  const { field, error, onChange } = props;
  const picture = field.type === "image";
  const { ways, send } = useSends(picture);
  const way = [...ways.values()].at(-1);
  const take = ([file]: File[]): void => {
    if (!file) return;
    way?.stop();
    const sending = send(file);
    onChange(sending);
    void sending.catch(() => undefined).then(onChange);
  };
  return (
    <Field label={field.label}>
      <Shown {...props} />
      <Choose
        {...{ label: field.label, picture, error, status: way, onFiles: take }}
        title={picture ? "Choose a picture" : "Choose a file"}
      />
    </Field>
  );
}

/** Takes several at once, one below the other. What is still on its way stands there too, and can be taken out. */
function FilesField({ field: { label, fields = [] }, value, error, onChange }: FieldProps) {
  const one = fields[0]!;
  const say = useSay();
  const picture = one.type === "image";
  const { ways, send, failed } = useSends(picture);
  const all = (value ?? []) as readonly Sent[];
  const newest = useRef(all);
  newest.current = all;
  const change = (next: readonly Sent[]) => onChange((newest.current = next));
  const add = (files: File[]): void => {
    const sent = files.map(send);
    change([...newest.current, ...sent]);
    for (const sending of sent)
      void sending
        .catch(() => undefined)
        .then((id) => change(newest.current.flatMap((it) => (it === sending ? (id ?? []) : it))));
  };
  const takeOut = (it: Sent): void => {
    ways.get(it)?.stop();
    change(newest.current.filter((other) => other !== it));
  };
  return (
    <Field label={label}>
      <Column gap="sm">
        {all.map((it, at) => (
          <Row key={typeof it === "string" ? it : at}>
            {typeof it === "string" ? <Shown field={one} value={it} /> : ways.get(it)?.text}
            {at > 0 && typeof it === "string" && (
              <Button
                variant="ghost"
                onPress={() => change(all.with(at, all[at - 1]!).with(at - 1, it))}
              >
                {say("Move up")}
              </Button>
            )}
            <Button variant="ghost" onPress={() => takeOut(it)}>
              {say("Take out")}
            </Button>
          </Row>
        ))}
        <Choose
          {...{ label, picture, error, status: failed, multiple: true, onFiles: add }}
          title={picture ? "Add pictures" : "Add files"}
        />
      </Column>
    </Field>
  );
}
/** The first three say enough where there is little room. */
function Several({ field: { fields = [] }, value }: Pick<FieldProps, "field" | "value">) {
  const all = (value ?? []) as readonly string[];
  return (
    <Row>
      {all.slice(0, 3).map((id) => (
        <Shown key={id} field={fields[0]!} value={id} />
      ))}
      {all.length > 3 && `+${all.length - 3}`}
    </Row>
  );
}

const both: FieldKind = {
  form: FileField,
  show: Shown,
  send: sendFile,
  list: { form: FilesField, show: Several },
};
/** For `FieldKinds`: how forms and `<Chat>` ask for a file, and how they show one. */
export const fields = { file: both, image: both };
