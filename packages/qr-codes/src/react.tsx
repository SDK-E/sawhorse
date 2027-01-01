import { useEffect, useMemo, useRef, useState } from "react";
import { Button, Column, Row, StatusText, useSay } from "sawhorse/react";
import { qrCode } from "./code.ts";

/** What stands in the code, and what it is for. */
export interface QrCodeProps {
  /** An address, or any other text. */
  value: string;
  /** What it is, for whoever can't see it: "Your ticket". */
  title: string;
  /** How wide, in pixels. Left out: 200. On paper at least 2 centimetres. */
  size?: number;
}

/** A code to hold in front of a camera. Always black on white, also on a dark page. */
export function QrCode({ value, title, size = 200 }: QrCodeProps) {
  const src = useMemo(() => `data:image/svg+xml,${encodeURIComponent(qrCode(value))}`, [value]);
  return <img alt={title} {...{ src }} width={size} height={size} style={{ maxWidth: "100%" }} />;
}

/** What happens with what was read. */
export interface QrReaderProps {
  /** Gets the text of the code. */
  onRead: (text: string) => void;
  /** Goes on after the first: at a door, or along a shelf. Left out: the camera goes off. */
  more?: boolean;
  /** What the button says. Left out: "Scan a code". */
  children?: string;
}

const WHY: Record<string, string> = {
  NotAllowedError: "The camera is not allowed here. Allow it in your browser, or choose a picture.",
  NotFoundError: "There is no camera here. Choose a picture.",
};
const NO_CAMERA = "The camera can't be opened. Choose a picture.";

/** The camera while it is on, and why it isn't. */
function useCamera({ onRead, more }: QrReaderProps) {
  const video = useRef<HTMLVideoElement>(null);
  const [isOn, setOn] = useState(false);
  const [trouble, setTrouble] = useState("");
  const told = useRef(onRead);
  told.current = onRead;
  useEffect(() => {
    if (!isOn) return;
    let isLeft = false;
    let end: (() => void) | undefined;
    const read = (text: string) => {
      navigator.vibrate?.(50);
      if (!more) setOn(false);
      told.current(text);
    };
    const open = async () => {
      const { watch } = await import("./camera.ts");
      end = await watch(video.current!, read);
      if (isLeft) end(); // gone before the camera was there
    };
    open().catch((error: Error) => {
      setOn(false);
      setTrouble(WHY[error.name] ?? NO_CAMERA);
    });
    return () => {
      isLeft = true;
      end?.();
    };
  }, [isOn, more]);
  const turn = (on: boolean) => {
    setTrouble("");
    setOn(on);
  };
  return { video, isOn, turn, trouble, setTrouble };
}

/** Reads a code with the camera, or from a picture. The camera goes on when somebody presses the button, and off again by itself. */
export function QrReader(props: QrReaderProps) {
  const say = useSay();
  const { video, isOn, turn, trouble, setTrouble } = useCamera(props);
  const picture = useRef<HTMLInputElement>(null);
  const look = async (file: File | undefined) => {
    if (!file) return;
    const { readPicture } = await import("./camera.ts");
    const text = await readPicture(file).catch(() => undefined);
    setTrouble(text === undefined ? "There is no code in this picture." : "");
    if (text !== undefined) props.onRead(text);
  };
  return (
    <Column>
      {isOn && (
        <video
          ref={video}
          muted
          playsInline
          aria-label={say("What the camera sees")}
          style={{
            width: "100%",
            maxWidth: 480,
            aspectRatio: "1",
            objectFit: "cover",
            borderRadius: 12,
          }}
        />
      )}
      <Row>
        <Button onPress={() => turn(!isOn)}>
          {isOn ? say("Turn the camera off") : (props.children ?? say("Scan a code"))}
        </Button>
        <Button variant="ghost" onPress={() => picture.current?.click()}>
          {say("Choose a picture")}
        </Button>
      </Row>
      <input
        ref={picture}
        hidden
        type="file"
        accept="image/*"
        onChange={({ target }) => {
          void look(target.files?.[0]);
          target.value = "";
        }}
      />
      <StatusText status={trouble ? { text: say(trouble), urgent: true } : undefined} />
    </Column>
  );
}
