import { useState, type ReactNode } from "react";
import { GridList, useDragAndDrop, type Key } from "react-aria-components";

export interface SortableListProps<Item> {
  /** What is in it, for whoever can't see it. */
  label: string;
  items: readonly Item[];
  /** With all ids as they stand now, and the one that was moved. When it throws, all stand as before. */
  onMove: (ids: string[], moved: string) => unknown;
  /** Each one as a `ListItem`. It gets its handle by itself. */
  children: (item: Item) => ReactNode;
  empty?: ReactNode;
}

/** Puts one before or after another. */
export function moveTo(ids: readonly string[], one: string, to: string, isAfter: boolean) {
  const others = ids.filter((id) => id !== one);
  const at = others.indexOf(to);
  return at < 0 ? [...ids] : others.toSpliced(at + (isAfter ? 1 : 0), 0, one);
}

/** Lines one puts in an order: with a mouse, a finger, or the keys (Enter on the handle, then the arrows). */
export function SortableList<Item extends { id: string }>(props: SortableListProps<Item>) {
  const { label, items, onMove, children, empty = null } = props;
  const before = items.map(({ id }) => id);
  const came = before.join(" ");
  // What was moved here stands until the server brings another order.
  const [moved, setMoved] = useState<{ came: string; ids: string[] }>();
  const ids = moved?.came === came ? moved.ids : before;
  const move = async (keys: ReadonlySet<Key>, to: Key, isAfter: boolean) => {
    const one = String([...keys][0]);
    const next = moveTo(ids, one, String(to), isAfter);
    setMoved({ came, ids: next });
    try {
      await onMove(next, one);
    } catch (error) {
      setMoved(undefined);
      throw error;
    }
  };
  const { dragAndDropHooks } = useDragAndDrop({
    getItems: (keys) => [...keys].map((key) => ({ "text/plain": String(key) })),
    onReorder: ({ keys, target }) => void move(keys, target.key, target.dropPosition === "after"),
  });
  return (
    <GridList
      className="s-list"
      aria-label={label}
      dragAndDropHooks={dragAndDropHooks}
      renderEmptyState={() => empty}
    >
      {ids.flatMap((id) => items.filter((item) => item.id === id).map(children))}
    </GridList>
  );
}
