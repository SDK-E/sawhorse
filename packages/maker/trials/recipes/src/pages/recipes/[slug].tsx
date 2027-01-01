import { Formatted } from "@sdk-e/sawhorse-editor/react";
import { NotFound, Page, Picture, useAsk, useList } from "sawhorse/react";
import { recipe } from "../../models/recipe.ts";
export default function One({ params: { slug } }: { params: { slug: string } }) {
  const {
    rows: [one],
    loading,
  } = useList(recipe, { where: { slug } });
  const photo = useAsk<{ name: string; size: number } | null>(
    one ? `/api/actions/photo-of?recipe=${one.id}` : "",
  );
  if (!one) return loading ? <Page /> : <NotFound />;
  return (
    <Page title={one.title}>
      <script type="application/ld+json">
        {JSON.stringify({ "@type": "Recipe", name: one.title })}
      </script>
      {one.photo && <Picture file={one.photo} alt={one.title} />}
      {photo && (
        <a href={`/api/files/${one.photo}`}>
          {photo.name}, {Math.round(photo.size / 1000)} kB
        </a>
      )}
      <a href={`/api/pdf/recipe/${one.id}`}>To print</a>
      <Formatted text={one.body} />
    </Page>
  );
}
