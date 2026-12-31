import { useTheme } from "@sdk-e/sawhorse-screens";
import { Button, ListBox, ListBoxItem, Popover, Select, SelectValue } from "react-aria-components";

const css = `
.sentence{font-size:var(--s-large);line-height:1.45;color:var(--s-muted)}
.sentence>*{display:inline}
.sentence button{display:inline;color:var(--s-text-color);text-decoration:underline 1.5px var(--s-outline);text-underline-offset:.28em}
.sentence button *{display:inline}`;

export interface SentenceChoice {
  accessibilityLabel: string;
  value: string;
  onChange: (value: string) => void;
  options: readonly { value: string; label: string }[];
}

/** Filters as a sentence one can read: the underlined words change it. */
export function SentenceForm({ pieces }: { pieces: readonly (string | SentenceChoice)[] }) {
  const { place } = useTheme();
  return (
    <div className="sentence">
      <style href="sentence" precedence="default">
        {css}
      </style>
      {pieces.map((piece) =>
        typeof piece === "string" ? (
          piece
        ) : (
          <Select
            key={piece.accessibilityLabel}
            aria-label={piece.accessibilityLabel}
            value={piece.value}
            onChange={(value) => piece.onChange(String(value))}
          >
            <Button>
              <SelectValue>{({ selectedText }) => selectedText}</SelectValue>
            </Button>
            {place && (
              <Popover className="s-popover" UNSTABLE_portalContainer={place}>
                <ListBox className="s-options">
                  {piece.options.map(({ value, label }) => (
                    <ListBoxItem key={value} id={value}>
                      {label}
                    </ListBoxItem>
                  ))}
                </ListBox>
              </Popover>
            )}
          </Select>
        ),
      )}
    </div>
  );
}
