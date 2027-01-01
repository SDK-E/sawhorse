import { field, model } from "sawhorse";

export const sale = model({
  name: "sale",
  title: "Sales",
  read: "everybody",
  write: "role:keeper",
  fields: {
    on: field.date(),
    at: field.time(),
    kind: field.choice("ticket", "book", "drink"),
    price: field.money("EUR"),
    seller: field.text().optional(),
  },
});
