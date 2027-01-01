import decodeQR from "qr/decode.js";
import { frameLoop, QRCanvas, rearCamera } from "qr/dom.js";

/** The same code counts again once it was away for so long, in milliseconds: it stays in front of the camera for a while. */
const AWAY = 2000;

/** Looks through the camera at the back, and says what it reads, once each time. Gives what ends it. */
export async function watch(
  video: HTMLVideoElement,
  read: (text: string) => void,
): Promise<() => void> {
  const camera = await rearCamera(video);
  const canvas = new QRCanvas();
  let last = "";
  let seen = 0;
  let isOver = false;
  const look = async () => {
    const text = await camera.readFrame(canvas, true);
    if (typeof text !== "string" || isOver) return;
    const isNew = text !== last || Date.now() - seen > AWAY;
    last = text;
    seen = Date.now();
    if (isNew) read(text);
  };
  const end = frameLoop(() => void look(), video);
  return () => {
    isOver = true;
    end();
    camera.stop();
  };
}

/** The code in a picture, or nothing. It may take its time: the picture is there only once. */
export async function readPicture(file: Blob): Promise<string | undefined> {
  const picture = await createImageBitmap(file);
  const at = Math.min(1, 2000 / Math.max(picture.width, picture.height));
  const [width, height] = [Math.round(picture.width * at), Math.round(picture.height * at)];
  const drawn = new OffscreenCanvas(width, height).getContext("2d")!;
  drawn.drawImage(picture, 0, 0, width, height);
  try {
    return decodeQR(drawn.getImageData(0, 0, width, height), { effort: Infinity, timeLimit: 3000 });
  } catch {
    return undefined;
  }
}
