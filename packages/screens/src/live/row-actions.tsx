import { useState } from "react";
import { Button } from "../button.tsx";
import { Row } from "../layout.tsx";
import { Sheet } from "../overlay.tsx";
import { useSay } from "../provider.tsx";
import { wordsOf } from "../values.ts";
import { ActionForm, type ActionFormProps } from "./form.tsx";

type RowAction = ActionFormProps["action"];
/** The same for each row, or asked of it: `(task) => (task.done ? [] : [finishTask])`. */
export type ActionsOf<Item> = readonly RowAction[] | ((item: Item) => readonly RowAction[]);

/** What can be done with one record. A press opens the form of it, with what is there already, or asks once more. */
export function RowActions<Item>({ actions, item }: { actions: ActionsOf<Item>; item: Item }) {
  const say = useSay();
  const [open, setOpen] = useState<RowAction>();
  const close = () => setOpen(undefined);
  const titleOf = ({ title, name }: RowAction) => say(title ?? wordsOf(name));
  // What people call it: before something is removed, one reads what.
  const called = (item as { names?: { id?: string | null } }).names?.id ?? "";
  return (
    <Row>
      {(typeof actions === "function" ? actions(item) : actions).map((one) => (
        <Button key={one.name} variant="ghost" onPress={() => setOpen(one)}>
          {titleOf(one)}
        </Button>
      ))}
      {open && (
        <Sheet open onClose={close} title={titleOf(open)} description={called}>
          <ActionForm action={open} values={item as object} hidden={["id"]} onDone={close} />
        </Sheet>
      )}
    </Row>
  );
}
