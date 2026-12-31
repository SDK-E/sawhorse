import { diffWords } from "diff";

const css = `
.diff{line-height:1.55;overflow-wrap:anywhere}
.diff del{color:var(--s-muted)}
.diff ins{text-decoration:none;font-weight:var(--s-strong);box-shadow:inset 0 -2px var(--s-text-color)}
.both{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,11em),1fr));gap:18px 22px}
.both section{border-top:1.5px solid var(--s-text-color);padding-top:8px}
.both dl>div{margin-top:8px}
.both dt{font-size:var(--s-small);color:var(--s-muted)}
.both dd{font-weight:var(--s-strong)}
.both [data-same] dd{font-weight:inherit;color:var(--s-muted)}`;
const Css = () => (
  <style href="diff-view" precedence="default">
    {css}
  </style>
);

/** Two versions of a text in one: what went is struck out, what came is marked. */
export const TextDiff = ({ before, after }: { before: string; after: string }) => (
  <p className="diff">
    <Css />
    {diffWords(before, after).map(({ value, added, removed }, at) =>
      added ? <ins key={at}>{value}</ins> : removed ? <del key={at}>{value}</del> : value,
    )}
  </p>
);

export interface DiffViewProps {
  names: readonly [string, string];
  rows: readonly { label: string; values: readonly [string, string] }[];
}

/** Two things beside each other. What is the same in both steps back. */
export const DiffView = ({ names, rows }: DiffViewProps) => (
  <div className="both">
    <Css />
    {names.map((name, side) => (
      <section key={name} aria-label={name}>
        <b>{name}</b>
        <dl>
          {rows.map(({ label, values }) => (
            <div key={label} data-same={values[0] === values[1] || undefined}>
              <dt>{label}</dt>
              <dd>{values[side]}</dd>
            </div>
          ))}
        </dl>
      </section>
    ))}
  </div>
);
