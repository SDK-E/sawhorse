import { useRef, useState } from "react";
import { useTheme } from "../provider.tsx";
import { useKinds } from "../values.ts";

/** The files that go with the next message. There is a button for them where the project has a place for files. */
export function useAttached(loading: boolean) {
  const { addFile } = useTheme().strings;
  const send = useKinds()["file"]?.send;
  const input = useRef<HTMLInputElement>(null);
  const [all, setAll] = useState<[File, Promise<string>][]>([]);
  const add = (file: File): void => {
    const sent = send!(file);
    sent.catch(() => {}); // said when the message leaves, which waits for it
    setAll((before) => [...before, [file, sent]]);
  };
  const actions = all.map(([file]) => ({
    label: `${file.name} ✕`,
    loading,
    onPress: () => setAll((before) => before.filter(([one]) => one !== file)),
  }));
  const choose = () => Object.assign(input.current!, { value: "" }).click();
  return {
    actions: send && [...actions, { label: addFile, onPress: choose }],
    sent: all.map(([, sent]) => sent),
    clear: () => setAll([]),
    field: (
      <input
        {...{ ref: input, type: "file", hidden: true, multiple: true, "aria-label": addFile }}
        onChange={({ target }) => [...target.files!].forEach(add)}
      />
    ),
  };
}
