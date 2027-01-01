import { NotFound, Page, Text, useList } from "sawhorse/react";
import { recipe } from "../../models/recipe.ts";
export default function One({ params: { slug } }: { params: { slug: string } }) {
  const {
    rows: [one],
    loading,
  } = useList(recipe, { where: { slug } });
  if (!one) return loading ? <Page /> : <NotFound />;
  return (
    <Page title={one.title}>
      <script type="application/ld+json">
        {JSON.stringify({ "@type": "Recipe", name: one.title })}
      </script>
      <Text>{one.body}</Text>
    </Page>
  );
}
