const css = `
.document{border:1px solid var(--s-border);padding:22px 20px;display:flex;flex-direction:column;gap:18px}
.document[data-draft]{border:1px dashed var(--s-outline)}
.document hr{border:0;border-top:1px solid var(--s-text-color);margin:0;width:100%}`;

export interface DocumentViewProps {
  title: string;
  number: string;
  draft?: boolean;
  /** Who it is for, line by line. */
  to: readonly string[];
  lines: readonly { text: string; description?: string; amount: string }[];
  sums: readonly (readonly [label: string, amount: string])[];
  total: readonly [label: string, amount: string];
  footer?: string;
}

const Pair = ({ pair, strong }: { pair: readonly [string, string]; strong?: boolean }) => (
  <p className="s-between" data-strong={strong}>
    <span>{pair[0]}</span>
    <span>{pair[1]}</span>
  </p>
);

/** A paper on the screen: an invoice, an offer, a receipt. */
export const DocumentView = (props: DocumentViewProps) => (
  <article className="document" data-draft={props.draft || undefined} aria-label={props.title}>
    <style href="document" precedence="default">
      {css}
    </style>
    <div>
      <p className="s-title">{props.title}</p>
      <small>{props.number}</small>
    </div>
    <div>
      {props.to.map((line) => (
        <p key={line}>{line}</p>
      ))}
    </div>
    <hr />
    {props.lines.map(({ text, description, amount }) => (
      <div key={text}>
        <Pair pair={[text, amount]} strong />
        <small>{description}</small>
      </div>
    ))}
    <div>
      {props.sums.map((pair) => (
        <Pair key={pair[0]} pair={pair} />
      ))}
    </div>
    <div className="s-large">
      <Pair pair={props.total} />
    </div>
    {props.footer && <small>{props.footer}</small>}
  </article>
);
