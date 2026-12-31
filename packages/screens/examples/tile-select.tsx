import { ListBox, ListBoxItem } from "react-aria-components";
import { Image, type ImageProps } from "./image.tsx";

const css = `
.tiles{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,8.6em),1fr));gap:18px 14px}
.tiles>*{cursor:pointer}
.tiles b{display:block;margin-top:8px;font-size:var(--s-small)}
.tiles [data-selected] figure>:first-child{outline:3px solid var(--s-text-color);outline-offset:-3px}
.tiles [data-selected] b::after{content:" ✓"}`;

export interface TileSelectProps {
  label: string;
  tiles: readonly { id: string; label: string; image: ImageProps }[];
  selected: string;
  onSelect: (id: string) => void;
}

/** One of several, chosen by its picture. */
export const TileSelect = ({ label, tiles, selected, onSelect }: TileSelectProps) => (
  <>
    <style href="tiles" precedence="default">
      {css}
    </style>
    <ListBox
      className="tiles"
      layout="grid"
      aria-label={label}
      selectionMode="single"
      selectedKeys={[selected]}
      onSelectionChange={(keys) => [...keys].forEach((key) => onSelect(String(key)))}
    >
      {tiles.map((tile) => (
        <ListBoxItem key={tile.id} id={tile.id} textValue={tile.label}>
          <Image {...tile.image} />
          <b>{tile.label}</b>
        </ListBoxItem>
      ))}
    </ListBox>
  </>
);
