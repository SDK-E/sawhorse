import { CalendarLink } from "@sdk-e/sawhorse-calendar-feeds/react";
import { List, ListItem, Page, Row, useList, useUser, useWriter } from "sawhorse/react";
import { evening } from "../models/evening.ts";

export default function Evenings() {
  const { rows } = useList(evening, { order: "starts" });
  const user = useUser();
  const write = useWriter();
  return (
    <Page title="Evenings" description="When the club meets">
      <Row>
        <CalendarLink feed="evenings" title="Evenings at the club" />
        {user && (
          <CalendarLink mine feed="evenings" title="My evenings">
            With an address of my own
          </CalendarLink>
        )}
      </Row>
      <List label="Evenings">
        {rows.map(({ id, title, place, starts }) => (
          <ListItem
            key={id}
            {...{ title }}
            description={place}
            date={write(starts, "time")}
            href={`/api/calendar-feeds/evenings/${id}.ics`}
          />
        ))}
      </List>
    </Page>
  );
}
