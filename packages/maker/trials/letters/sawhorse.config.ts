import { search } from "@sdk-e/sawhorse-search";
import { config } from "sawhorse";

export default config({ name: "letters", addOns: [search()] });
