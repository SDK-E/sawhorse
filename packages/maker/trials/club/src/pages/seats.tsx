import { Page, Text } from "sawhorse/react";
import { useSettings } from "@sdk-e/sawhorse-settings/react";
import type * as all from "../settings.ts";
export default function Seats() {
  const now = useSettings<typeof all>();
  return (
    <Page title="Seats">
      <Text>{`There are ${now?.seats} seats`}</Text>
    </Page>
  );
}
