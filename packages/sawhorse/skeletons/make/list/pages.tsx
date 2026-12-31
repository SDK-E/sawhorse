import { ActionForm, Page, Table, useList } from "sawhorse/react";
import { addMyThing, changeMyThing, removeMyThing } from "../actions/my-thing.ts";
import { myThing } from "../models/my-thing.ts";

export default function MyThing() {
  return (
    <Page title="my-thing">
      <Table of={useList(myThing)} actions={[changeMyThing, removeMyThing]} />
      <ActionForm action={addMyThing} />
    </Page>
  );
}
