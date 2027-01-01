import { QrCode, QrReader } from "@sdk-e/sawhorse-qr-codes/react";
import { useState } from "react";
import { Column, Page, Text } from "sawhorse/react";

const CARD = "https://club.example/members/1";

/** Everybody holds their card in front of the camera. */
export default function Door() {
  const [read, setRead] = useState<string[]>([]);
  return (
    <Page title="Door" description="Hold your card in front of the camera">
      <Column>
        <QrCode value={CARD} title="Your card" />
        <QrReader more onRead={(text) => setRead((all) => [...all, text])} />
        {read.map((text, n) => (
          <Text key={n}>{`Came in: ${text}`}</Text>
        ))}
      </Column>
    </Page>
  );
}
