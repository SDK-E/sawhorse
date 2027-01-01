import { field, model } from "sawhorse";
export const entry = model({ name: "entry", read: "everybody", fields: { n: field.number() } });
