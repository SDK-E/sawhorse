import { setting } from "@sdk-e/sawhorse-settings";
import { field } from "sawhorse";
export const seats = setting(field.number().min(1).default(12), {
  title: "Seats",
  section: "Tables",
  public: true,
});
