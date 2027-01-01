import { useState } from "react";
import { ActionForm, EmptyState, Page } from "sawhorse/react";
import { writeToUs } from "../actions/write-to-us.ts";

export default function Write() {
  const [sent, setSent] = useState(false);
  return (
    <Page title="Write to us" description="We read every message">
      {sent ? (
        <EmptyState title="Thank you" description="We have your message." />
      ) : (
        <ActionForm action={writeToUs} label="Send" onDone={() => setSent(true)} />
      )}
    </Page>
  );
}
