import { Page, useList } from "sawhorse/react";
import { entry } from "../models/entry.ts";

/** One list, three times: whole, in two pieces, and its beginning. */
export default function Many() {
  return (
    <Page title="Many">
      {[Infinity, 700, 20].map((limit) => (
        <Sum key={limit} limit={limit} />
      ))}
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
