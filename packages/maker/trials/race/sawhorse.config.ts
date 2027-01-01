import { maps } from "@sdk-e/sawhorse-maps";
import { config } from "sawhorse";

export default config({
  name: "race",
  // A map of its own: the trial asks nobody outside.
  addOns: [maps({ file: "town.pmtiles", start: { near: { latitude: 0.5, longitude: 0.5 }, within: 40 } })],
});
