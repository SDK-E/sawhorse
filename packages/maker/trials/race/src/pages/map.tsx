import { PlacesMap } from "@sdk-e/sawhorse-maps/react";
import { ActionForm, Column, Page, Table, useList } from "sawhorse/react";
import { addPost } from "../actions/post.ts";
import { post } from "../models/post.ts";

/** Where there is water on the way. */
export default function Map() {
  const posts = useList(post);
  return (
    <Page title="Water on the way">
      <Column>
        <PlacesMap places={posts.rows.map(({ name, at }) => ({ at, title: name }))} />
        <ActionForm action={addPost} label="Put it on the map" />
        <Table label="All" of={posts} />
      </Column>
    </Page>
  );
}
