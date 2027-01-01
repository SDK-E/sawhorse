import { Page, Table, useList } from "sawhorse/react";
import { letter } from "../models/letter.ts";

export default function Letters() {
  const letters = useList(letter);
  return (
    <Page title="Letters">
      <Table label="All" of={letters} />
    </Page>
  );
}
