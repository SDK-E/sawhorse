import { action } from "sawhorse";
import { parcel } from "../models/parcel.ts";

export const sendParcel = action({
  name: "send-parcel",
  description: "Announces a parcel and says what it costs",
  limit: "100 per hour",
  inputSchema: parcel.pick("to", "city", "grams"),
  execute: async (values) => {
    const { id } = await parcel.create(values);
    return { id, cents: priceOf(values.grams) };
  },
});

const priceOf = (grams: number): number => 490 + Math.ceil(grams / 1000) * 120;
