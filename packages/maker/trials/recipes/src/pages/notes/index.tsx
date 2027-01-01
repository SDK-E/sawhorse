import { Page } from "sawhorse/react";
import { Notes } from "../../parts/note-list.tsx";

export default function AllNotes() {
  return (
    <Page title="Notes" description="What we learned, what we made">
      <Notes />
    </Page>
  );
}
