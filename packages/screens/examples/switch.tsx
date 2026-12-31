import { Switch as Turn } from "react-aria-components";

const css = `
.switch{width:50px;height:30px;flex:none;padding:3px;border-radius:99px;background:var(--s-outline);transition:background-color .2s}
.switch::before{content:"";display:block;width:24px;height:24px;border-radius:50%;background:var(--s-background);transition:margin .2s}
[data-selected]>.switch{background:var(--s-accent)}
[data-selected]>.switch::before{margin-inline-start:20px}`;

export interface SwitchProps {
  label: string;
  description?: string;
  value: boolean;
  onChange: (value: boolean) => void;
}

/** Something that is on or off, and changes at once. In a form that is sent later, take a Checkbox. */
export const Switch = ({ label, description, value, onChange }: SwitchProps) => (
  <Turn className="s-option" isSelected={value} onChange={onChange}>
    <style href="switch" precedence="default">
      {css}
    </style>
    <span>
      <b>{label}</b>
      {description && <small>{description}</small>}
    </span>
    <i className="switch" aria-hidden />
  </Turn>
);
