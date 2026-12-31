import { pagesOf } from "../find.ts";
import { loadOnce } from "../load.ts";
import { bold, cut, dim } from "../terminal.ts";

/** Prints everything the framework found. Something that is missing here isn't in the right folder. */
export async function list(root: string, json: boolean): Promise<number> {
  const { things, config } = await loadOnce(root);
  const all = [
    ...things
      .filter(({ inside }) => inside !== "model")
      .map(({ kind, name, description = "", file }) => ({ kind, name, description, file })),
    ...pagesOf(root, config).map(({ path, file }) => ({
      kind: "page",
      name: path,
      description: "",
      file,
    })),
  ];
  if (json) console.log(JSON.stringify(all, null, 2));
  else {
    const wide = Math.max(0, ...all.map(({ name }) => name.length));
    const far = Math.max(0, ...all.map(({ file }) => file.length));
    for (const [kind, some] of Object.entries(Object.groupBy(all, (one) => one.kind))) {
      console.log(`\n  ${bold(`${kind}s`)}`);
      for (const { name, file, description } of some!)
        console.log(
          cut(`    ${name.padEnd(wide)}  ${dim(file.padEnd(far))}  ${description}`.trimEnd()),
        );
    }
    console.log(all.length > 0 ? "" : "  Nothing yet. Run: sawhorse make model idea");
  }
  return 0;
}
