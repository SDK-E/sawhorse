import { field, model, type Model, type z } from "sawhorse";

/** Whoever made it looks after it. Shared, all of their organization do. */
const MAY = ["own", ["organization", "when:shared"]] as const;

const ofEndpoint = {
  url: field.text().meta({ title: "Address" }),
  /** What it wants to hear: `["order.paid"]`. */
  events: field.list(field.text()),
  note: field.text().optional(),
  shared: field.boolean(),
  /** Why nothing goes there any more. Left out: it does. */
  off: field.choice("by hand", "gone", "failing").optional(),
  /** Since when nothing has arrived. */
  failing: field.time().optional(),
};
/** An address of another program that wants to hear what happens. */
export const webhookEndpoint: Model<typeof ofEndpoint> = model({
  name: "webhook-endpoint",
  description: "An address that is told what happens",
  fields: ofEndpoint,
  read: MAY,
  write: MAY,
});

const ofSecret = {
  endpoint: field.link(webhookEndpoint) as z.ZodString,
  secret: field.text(),
  /** An older one still signs until then, so that nothing is lost while it is changed over there. */
  until: field.time().optional(),
};
/** What the letters to an address are signed with. Nobody reads it but this package. */
export const webhookKey: Model<typeof ofSecret> = model({
  name: "webhook-key",
  description: "What the letters to an address are signed with",
  fields: ofSecret,
  read: [],
  write: [],
});

const ofDelivery = {
  endpoint: field.link(webhookEndpoint) as z.ZodString,
  event: field.text(),
  /** Exactly what is sent and signed. */
  body: field.longText(),
  status: field.choice("waiting", "arrived", "failed").default("waiting"),
  tries: field.number().default(0),
  /** What came back the last time: `"200"`, or why nothing did. */
  answer: field.text().optional(),
  /** When it is tried again. */
  next: field.time().optional(),
};
/** One thing that was told to one address. */
export const webhookDelivery: Model<typeof ofDelivery> = model({
  name: "webhook-delivery",
  description: "Something that was told to an address",
  fields: ofDelivery,
  read: ["with:endpoint"],
  write: [],
});
