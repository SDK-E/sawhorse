import { Page, useList } from "sawhorse/react";
import { entry } from "../models/entry.ts";

/** One list, four times: whole, in two pieces, its beginning, and asked for by the numbers of its records. */
export default function Many() {
  return (
    <Page title="Many">
      {[Infinity, 700, 20].map((limit) => (
        <Sum key={limit} limit={limit} />
      ))}
      <Named />
    </Page>
  );
}

function Sum({ limit }: { limit: number }) {
  const { rows, loading, more } = useList(entry, { order: "n", limit });
  const sum = rows.reduce((all, one) => all + one.n, 0);
  return (
    <p>
      {loading ? "loading" : "ready"} {rows.length} {sum} {more ? "more" : "end"}
    </p>
  );
}

/** Far more numbers than an address can hold. */
function Named() {
  const { rows } = useList(entry, { limit: Infinity });
  const others = Array.from({ length: 3000 }, (_, n) => `nobody-${n}`);
  const id = [...rows.map((one) => one.id), ...others];
  const named = useList(entry, { where: { id }, limit: Infinity });
  if (named.error) throw named.error;
  return <p>{named.loading ? "loading" : `${named.rows.length} by their numbers`}</p>;
}
