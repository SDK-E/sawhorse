import { SearchBox } from "@sdk-e/sawhorse-search/react";
import { Page } from "sawhorse/react";

/** By what it is called, or by what somebody would like to eat. */
export default function Find() {
  return (
    <Page title="Find a recipe">
      <SearchBox in={["recipe"]} />
    </Page>
  );
}
