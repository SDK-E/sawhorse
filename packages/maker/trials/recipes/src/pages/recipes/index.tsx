import { List, ListItem, Page, useList, useSearchParams } from "sawhorse/react";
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
          <ListItem key={r.id} id={r.id} title={r.title} href={`/recipes/${r.slug}`} />
        ))}
      </List>
    </Page>
  );
}
