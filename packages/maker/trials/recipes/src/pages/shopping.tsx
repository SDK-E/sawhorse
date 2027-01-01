import { Together } from "@sdk-e/sawhorse-editor/react";
import { Page, useList } from "sawhorse/react";
import { shopping } from "../models/shopping.ts";

export default function Shopping() {
  const [list] = useList(shopping).rows;
  return (
    <Page title="What we need" description="One shopping list, written by everybody at once">
      {list && <Together of={shopping} record={list} field="items" />}
    </Page>
  );
}
