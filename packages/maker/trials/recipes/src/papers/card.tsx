import { Formatted } from "@sdk-e/sawhorse-editor/react";
import { paper } from "@sdk-e/sawhorse-pdf";
import { recipe } from "../models/recipe.ts";

/** A card for the kitchen door. */
export const card = paper({
  name: "recipe",
  of: (id) => recipe.get(id),
  title: (one) => one.title,
  size: "a5",
  css: "img { height: 60mm; object-fit: cover; width: 100%; }",
  draw: (one, { number }) => (
    <>
      <h1>{one.title}</h1>
      <p>{number(one.minutes, { style: "unit", unit: "minute", unitDisplay: "long" })}</p>
      {one.photo && <img src={`/api/files/${one.photo}`} alt="" />}
      <Formatted text={one.body} />
    </>
  ),
});
