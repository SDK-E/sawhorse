import { action, z } from "sawhorse";
import { parcel } from "../models/parcel.ts";

export const findParcel = action({
  name: "find-parcel",
  description: "Says where a parcel is",
  effect: "read", // so it also answers GET /api/actions/find-parcel?id=…
  inputSchema: z.object({ id: z.string() }),
  execute: ({ id }) => parcel.get(id),
});
