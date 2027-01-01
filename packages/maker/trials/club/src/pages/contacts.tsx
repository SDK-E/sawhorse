import { Page, Row, Table, useList } from "sawhorse/react";
import { Download, FillFromSpreadsheet } from "@sdk-e/sawhorse-spreadsheets/react";
import { addContact } from "../actions/add-contact.ts";
import { contact } from "../models/contact.ts";
export default function Contacts() {
  return (
    <Page title="Contacts">
      <Row>
        <Download of={contact} order="name" />
        <Download of={contact} as="csv" label="CSV" />
        <FillFromSpreadsheet action={addContact} />
      </Row>
      <Table
        of={useList(contact, { order: "name" })}
        filters={["name", "born", "team", "fee", "pays", "kind"]}
      />
    </Page>
  );
}
