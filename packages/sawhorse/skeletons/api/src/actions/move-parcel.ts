import { action, z } from "sawhorse";
import { parcel } from "../models/parcel.ts";

export const moveParcel = action({
  name: "move-parcel",
  description: "Says that a parcel is on its way, or delivered",
  roles: ["courier"],
  inputSchema: parcel.pick("state").extend({ id: z.string() }),
  execute: ({ id, state }) => parcel.change(id, { state }),
});
