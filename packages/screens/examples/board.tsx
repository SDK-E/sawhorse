import { Menu, Text } from "@sdk-e/sawhorse-screens";
import { GridList, GridListItem, useDragAndDrop } from "react-aria-components";

const css = `
.board{display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:22px 14px;margin:0 -4px;align-items:start}
.board .lane{padding:0 4px 6px}
.board [role=grid]{min-height:80px;border-radius:var(--s-box-radius);padding:4px}
.board [data-drop-target]{box-shadow:inset 0 0 0 1.5px var(--s-text-color)}
.board [role=row]{display:flex;justify-content:space-between;align-items:center;gap:8px;padding:9px 6px 9px 14px;min-height:44px;border:1px solid var(--s-outline);border-radius:var(--s-box-radius);margin-bottom:8px;background:var(--s-background)}
.board [role=row] small{display:block}
.board [role=row] .s-dots{margin:0 0 0 -8px}`;

export interface BoardCard {
  id: string;
  title: string;
  description?: string;
}
export interface BoardColumn {
  id: string;
  label: string;
  cards: readonly BoardCard[];
}
export interface BoardProps {
  columns: readonly BoardColumn[];
  onOpen: (id: string) => void;
  /** By hand, by keys, or from the menu of a card. */
  onMove: (id: string, column: string) => void;
}

/** Cards in columns, moved from one to the next. */
export const Board = ({ columns, ...board }: BoardProps) => (
  <div className="board">
    <style href="board" precedence="default">
      {css}
    </style>
    {columns.map((column) => (
      <Lane key={column.id} column={column} columns={columns} {...board} />
    ))}
  </div>
);

function Lane({ column, columns, onOpen, onMove }: BoardProps & { column: BoardColumn }) {
  const move = async (items: readonly unknown[]): Promise<void> => {
    for (const item of items as { getText: (type: string) => Promise<string> }[])
      onMove(await item.getText("card"), column.id);
  };
  const { dragAndDropHooks } = useDragAndDrop({
    getItems: (keys) => [...keys].map((key) => ({ card: String(key) })),
    acceptedDragTypes: ["card"],
    onRootDrop: ({ items }) => void move(items),
    onInsert: ({ items }) => void move(items),
  });
  return (
    <section aria-label={column.label}>
      <div className="lane">
        <b>{column.label}</b> <small>{column.cards.length}</small>
      </div>
      <GridList
        aria-label={column.label}
        dragAndDropHooks={dragAndDropHooks}
        renderEmptyState={() => <Text muted>Nothing here.</Text>}
      >
        {column.cards.map(({ id, title, description }) => (
          <GridListItem key={id} id={id} textValue={title} onAction={() => onOpen(id)}>
            <span>
              <b>{title}</b>
              <small>{description}</small>
            </span>
            <Menu
              accessibilityLabel={`More, ${title}`}
              items={columns
                .filter((one) => one.id !== column.id)
                .map((one) => ({
                  label: `Move to ${one.label}`,
                  onPress: () => onMove(id, one.id),
                }))}
            />
          </GridListItem>
        ))}
      </GridList>
    </section>
  );
}
