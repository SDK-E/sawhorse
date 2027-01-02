import { Button, Column, Page, Text, useAsk } from "sawhorse/react";
import { Address, type Described } from "../parts/address.tsx";
import { theme } from "../parts/theme.ts";

/** What a developer needs to use your API. It is made from your actions, so it is never out of date. */
export default function Home() {
  // It shows only what the visitor may do: whoever is a courier sees more.
  const all = useAsk<Described>("/api/openapi.json");
  const actions = Object.entries(all?.paths ?? {}).flatMap(([path, { post }]) =>
    post && path.startsWith("/api/actions/") ? [{ path, ...post }] : [],
  );
  return (
    <Page
      title="{{title}} for your programs"
      description="Every address, what it takes and how to call it"
      theme={theme}
      wide
      intro={
        <Text>
          Send JSON, get JSON. The whole description is at <a href="/api/openapi.json">/api/openapi.json</a>,
          and Claude or ChatGPT can use the same actions at <code>/mcp</code>.
        </Text>
      }
    >
      <Button href="/account/keys">Your keys</Button>
      <Column gap="lg">
        {actions.map((one) => (
          <Address key={one.path} {...one} />
        ))}
      </Column>
    </Page>
  );
}
