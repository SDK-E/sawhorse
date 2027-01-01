/** All notes, the newest first. A new file in src/pages/notes is on the list by itself. */
const files = import.meta.glob<Record<string, string>>("../pages/notes/*.md", {
  import: "about",
  eager: true,
});

export const notes = Object.entries(files)
  .map(([file, about]) => ({
    href: file.replace("../pages", "").replace(".md", ""),
    title: about["title"] ?? "",
    description: about["description"] ?? "",
    date: about["date"] ?? "",
  }))
  .toSorted((a, b) => b.date.localeCompare(a.date));
