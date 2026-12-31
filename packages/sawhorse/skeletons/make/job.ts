import { job } from "sawhorse";

export const myThing = job({
  name: "my-thing",
  schedule: "every day at 8:00",
  timeZone: "Europe/Paris",
  execute: () => "done",
});
