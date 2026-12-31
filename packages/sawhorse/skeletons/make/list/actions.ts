import { myThing } from "../models/my-thing.ts";

/** Three addresses, each with its form. Who may use them is what `write` of the model says. */
export const { create: addMyThing, change: changeMyThing, remove: removeMyThing } = myThing.tools;
