import { Page } from "sawhorse/react";
import { Accounts } from "./react.tsx";

/** What stands at `/accounts` as long as the project has no page of its own there. */
export default function LinkedAccounts() {
  return (
    <Page title="Linked accounts">
      <Accounts />
    </Page>
  );
}
