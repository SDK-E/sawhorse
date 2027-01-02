import { Button, Heading, Page, Row, Section, Text } from "sawhorse/react";
import { Notes } from "../parts/note-list.tsx";

export default function Home() {
  return (
    <Page description="Say here in one sentence what this is, for search engines and links">
      <title>{{title}}</title>
      <Heading size="display">Say in one sentence what you do, and for whom.</Heading>
      <Text size="large">
        Then say what somebody gets from it. This text is in src/pages/index.tsx, and the page changes
        when you save.
      </Text>
      <Row>
        <Button href="/write">Write to us</Button>
        <Button href="/about" variant="ghost">
          Who we are
        </Button>
      </Row>
      <Section title="Notes" action={{ label: "All notes", href: "/notes" }}>
        <Notes most={3} />
      </Section>
    </Page>
  );
}
