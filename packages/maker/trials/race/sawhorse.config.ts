import { maps } from "@sdk-e/sawhorse-maps";
import { voice } from "@sdk-e/sawhorse-voice";
import { config } from "sawhorse";
import { ear } from "./src/ear.ts";

export default config({
  name: "race",
  // A map of its own: the trial asks nobody outside.
  addOns: [
    voice({ hear: ear, guests: true }),
    maps({ file: "town.pmtiles", start: { near: { latitude: 0.5, longitude: 0.5 }, within: 40 } }),
  ],
});
