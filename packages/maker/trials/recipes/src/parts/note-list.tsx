import { List, ListItem } from "sawhorse/react";
import { notes } from "./notes.ts";

/** The newest notes. */
export const Notes = ({ most }: { most?: number }) => (
  <List label="Notes">
    {notes.slice(0, most).map(({ href, title, description, date }) => (
      <ListItem
        key={href}
        id={href}
        href={href}
        title={title}
        description={description}
        date={date}
      />
    ))}
  </List>
);
