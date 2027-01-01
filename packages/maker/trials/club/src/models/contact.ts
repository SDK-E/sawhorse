import { field, model } from "sawhorse";
export const team = model({ name: "team", read: "everybody", fields: { name: field.text() } });
export const contact = model({
  name: "contact",
  read: "everybody",
  fields: {
    name: field.text().min(2),
    email: field.text().optional(),
    born: field.date(),
    team: field.link(team).optional(),
    fee: field.money("EUR").optional(),
    since: field.time().optional(),
    pays: field.boolean().optional(),
    kind: field.choice("full", "half-price").optional(),
  },
});
