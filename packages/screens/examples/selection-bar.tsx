import { Button, type Action } from "@sdk-e/sawhorse-screens";

const css = `
.chosen{position:fixed;z-index:15;inset:auto 16px 74px;margin:auto;width:fit-content;display:flex;flex-wrap:wrap;gap:8px 22px;align-items:center;padding:16px 26px;border-radius:28px;background:var(--s-background);box-shadow:inset 0 0 0 1.5px var(--s-text-color),0 10px 30px #0000001a}`;

export interface SelectionBarProps {
  /** "3 chosen" */
  text: string;
  /** What one can do with all of them, and how to choose none. */
  actions: readonly Action[];
}

/** What can be done with the chosen lines of a `List`. Show it while something is chosen. */
export const SelectionBar = ({ text, actions }: SelectionBarProps) => (
  <div className="chosen" role="toolbar" aria-label={text}>
    <style href="chosen" precedence="default">
      {css}
    </style>
    <b role="status">{text}</b>
    {actions.map((action) => (
      <Button key={action.label} variant="ghost" {...action}>
        {action.label}
      </Button>
    ))}
  </div>
);
