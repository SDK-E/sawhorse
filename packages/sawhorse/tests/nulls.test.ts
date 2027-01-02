import { expect, test } from "vitest";
import { nullPlaces } from "../src/develop/nulls.ts";

const at = (files: Record<string, string>) =>
  nullPlaces(new Map(Object.entries(files))).map(
    ({ file, line, says }) => `${file}:${line} ${says}`,
  );

test("comparisons with undefined are found, in the page and in what a hook hands on", () => {
  const files = {
    "hook.ts": `export const useBeds = () => useAsk<Bed[]>("/api/beds");\nexport function useOne(id: string) {\n  const one = useAsk<Bed>(id);\n  return one;\n}`,
    "page.tsx": `const beds = useBeds();\nif (beds === undefined) wait();\nconst one = useOne("1");\nconst isHere = typeof one !== "undefined";\nconst calm = one == null || !beds;`,
  };
  expect(at(files)).toEqual([
    'page.tsx:2 "beds" may be null here too',
    'page.tsx:4 "one" may be null here too',
  ]);
});

test("defaults of parts and functions are found where null gets to them", () => {
  const files = {
    "list.tsx": `export function List({ rows = [], title }: P) { return rows.map(draw); }\nexport const Sum = ({ of }: P) => (of === undefined ? null : of.length);\nexport const many = (rows: Bed[] = []) => rows.length;`,
    "page.tsx": `export default function Page() {\n  const beds = useAsk<Bed[]>("/api/beds");\n  many(beds);\n  many(beds ?? []);\n  return (\n    <List\n      rows={beds}\n      title={beds}\n    />\n  );\n}\nconst Other = () => <Sum of={useAsk("/api/sums")} />;`,
  };
  expect(at(files)).toEqual([
    "page.tsx:3 many(…) has an answer for undefined, and not for null",
    "page.tsx:7 <List rows> has an answer for undefined, and not for null",
    "page.tsx:12 <Sum of> has an answer for undefined, and not for null",
  ]);
});

test("what is taken apart or hidden from the types is found, and what is right stays quiet", () => {
  const files = {
    "page.tsx": `const { name } = useAsk<Bed>("/api/bed");\nconst bed = useAsk("/api/bed") as Bed | undefined;\nconst good = useAsk("/api/bed") as Bed | null | undefined;\nconst { paths = {} } = useAsk<Offers>("/api/offers") ?? {};\nconst beds = useAsk<Bed[]>("/api/beds") ?? undefined;\nif (beds === undefined) wait();\nif (!good) wait();`,
  };
  expect(at(files)).toEqual([
    "page.tsx:1 takes it apart, which null refuses",
    'page.tsx:2 "as" hides from the types that it may be null',
  ]);
});
