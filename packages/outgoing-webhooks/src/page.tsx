import { Page, useSay } from "sawhorse/react";
import { Webhooks } from "./react.tsx";

/** What stands at `/webhooks` as long as the project has no page of its own there. */
export default function WebhooksPage() {
  return (
    <Page title={useSay()("Webhooks")}>
      <Webhooks />
    </Page>
  );
}
