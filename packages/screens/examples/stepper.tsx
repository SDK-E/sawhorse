const css = `
.stepper{display:grid;gap:7px;list-style:none;font-size:var(--s-small)}
.stepper li{display:grid;grid-template-columns:18px minmax(0,1fr);gap:10px;align-items:baseline}
.stepper li::before{content:"";width:9px;height:9px;border-radius:50%;box-shadow:inset 0 0 0 1.5px var(--s-outline);justify-self:center;transform:translateY(-1px)}
.stepper [data-status=later]{color:var(--s-muted)}
.stepper [data-status=done]::before{background:var(--s-text-color);box-shadow:none}
.stepper [data-status=now]{font-weight:var(--s-strong)}
.stepper [data-status=now]::before{box-shadow:inset 0 0 0 2.5px var(--s-text-color)}
.stepper [data-status=deadline]::before{border-radius:0;box-shadow:none;width:3px;height:1em;background:var(--s-text-color);transform:translateY(2px)}
.stepper[data-across]{display:flex;gap:4px;text-align:center}
.stepper[data-across] li{flex:1;display:block}
.stepper[data-across] li::before{display:block;margin:0 auto 8px}
.stepper small{display:block}`;

export interface Step {
  text: string;
  date?: string;
  status: "done" | "now" | "later" | "deadline";
}

/** Where a thing stands on its way. `across`: beside each other, for three or four. */
export const Stepper = (props: { label: string; steps: readonly Step[]; across?: boolean }) => (
  <ol className="stepper" aria-label={props.label} data-across={props.across || undefined}>
    <style href="stepper" precedence="default">
      {css}
    </style>
    {props.steps.map(({ text, date, status }) => (
      <li key={text} data-status={status} aria-current={status === "now" ? "step" : undefined}>
        <span>
          {text}
          {date && (props.across ? <small>{date}</small> : `, ${date}`)}
        </span>
      </li>
    ))}
  </ol>
);
