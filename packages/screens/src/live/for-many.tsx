import { useState } from "react";
import type { Selection } from "react-aria-components";
import { Button } from "../button.tsx";
import { Sheet } from "../overlay.tsx";
import { useSay, useTheme } from "../provider.tsx";
import { wordsOf } from "../values.ts";
import { ActionForm, type ActionFormProps } from "./form.tsx";

type RowAction = ActionFormProps["action"];
interface Item {
  id: string | number;
}

/** Which rows of a table somebody ticked. A row that leaves the table is no longer chosen. */
export function useChosen(rows: readonly Item[], isOn: boolean) {
  const [picked, setPicked] = useState<ReadonlySet<string | number>>(new Set());
  const chosen = rows.filter(({ id }) => picked.has(id)).map(({ id }) => String(id));
  const leave = (id: string) =>
    setPicked((old) => new Set([...old].filter((one) => String(one) !== id)));
  if (!isOn) return { chosen, leave };
  return {
    chosen,
    leave,
    selectionMode: "multiple" as const,
    selectedKeys: picked,
    onSelectionChange: (now: Selection) =>
      setPicked(now === "all" ? new Set(rows.map(({ id }) => id)) : now),
  };
}

interface ForManyProps {
  actions: readonly RowAction[];
  chosen: readonly string[];
  onEach: (id: string) => void;
}
/** What can be done with the rows that are ticked. It stays in sight under a long table. */
export function ForMany({ actions, chosen, onEach }: ForManyProps) {
  const say = useSay();
  const { strings } = useTheme();
  const [open, setOpen] = useState<RowAction>();
  const close = () => setOpen(undefined);
  const titleOf = ({ title, name }: RowAction) => say(title ?? wordsOf(name));
  if (chosen.length === 0 && !open) return null;
  return (
    <div className="s-many" role="group" aria-label={strings.chosen(chosen.length)}>
      <span aria-live="polite">{strings.chosen(chosen.length)}</span>
      {actions.map((one) => (
        <Button key={one.name} variant="ghost" onPress={() => setOpen(one)}>
          {titleOf(one)}
        </Button>
      ))}
      {open && (
        <Sheet
          open
          onClose={close}
          title={titleOf(open)}
          description={strings.chosen(chosen.length)}
        >
          <ActionForm action={open} hidden={["id"]} each={chosen} {...{ onEach }} onDone={close} />
        </Sheet>
      )}
    </div>
  );
}
