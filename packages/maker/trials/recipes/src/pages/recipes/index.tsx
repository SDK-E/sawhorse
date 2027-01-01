import { List, ListItem, Page, Picture, useList, useSearchParams } from "sawhorse/react";
import { recipe } from "../../models/recipe.ts";
export default function All() {
  const tag = useSearchParams().get("tag");
  const { rows } = useList(recipe, {
    order: "title",
    ...(tag ? { where: { tags: { has: tag } } } : {}),
  });
  return (
    <Page title="Recipes">
      <List label="Recipes">
        {rows.map((r) => (
          <ListItem key={r.id} id={r.id} title={r.title} leading={r.photo && <Picture width={120} file={r.photo} alt="" />} href={`/recipes/${r.slug}`} />
        ))}
      </List>
    </Page>
  );
}
