import { existsSync } from "node:fs";
import { join } from "node:path";
import { expect, test as always, vi } from "vitest";
import { whatChanged, writePublic } from "../src/commands/mirror.ts";
import { author, hasHome, identity } from "../src/identity.ts";
import { inPublic, lockfileInPublic } from "../src/names.ts";
import { filesIn, privateFiles, privateIn, publicFiles, publicForm } from "../src/public.ts";
import { commit, emptyPart, scratchFolder } from "./scratch.ts";

/** The public copy is made at home only. In the copy itself there is nothing to make. */
const test = always.runIf(hasHome);

test("the public copy holds the part, and nothing of the place it is made in", () => {
  const part = emptyPart();
  part.manifest = { ...part.manifest, maker: { floor: 2, private: ["notes"] } };
  part.write("notes.md", "For everybody.\n");
  const home = identity.host || "https://home.example";
  part.write(
    "pnpm-lock.yaml",
    `  a: {integrity: sha512-x==, tarball: ${home}/packages/a.tgz}\n  b: {integrity: sha512-y==}\n`,
  );
  commit(part.folder, "chore: more");
  const copy = scratchFolder();
  writePublic(part, copy, () => "sha512-public==");
  const files = filesIn(copy);
  expect([...files.keys()]).toEqual(
    expect.arrayContaining(["LICENSE", "SECURITY.md", "packages/sample/notes.md"]),
  );
  expect([...files.keys()].join(" ")).not.toMatch(/npmrc|change\.yml|packages\/sample\/SECURITY/);
  if (identity.host)
    expect(String(files.get("packages/sample/pnpm-lock.yaml"))).toBe(
      "  a: {integrity: sha512-x==}\n  b: {integrity: sha512-y==}\n",
    );

  // What a part no longer has goes in the copy too, and the other parts stay.
  part.write("notes.md", "");
  part.manifest = { ...part.manifest, name: `${identity.prefix}other` };
  writePublic(part, copy, () => "sha512-public==");
  expect(existsSync(join(copy, "packages/sample/notes.md"))).toBe(true);
});

test("what strangers may not read is named with its file", () => {
  const part = emptyPart();
  expect(privateFiles(publicFiles(part))).toEqual([]);
  vi.stubEnv("FORBIDDEN_WORDS", "Acme Shop, acme\\.example");
  part.write("GUIDE.md", "Made for the acme shop.\n");
  part.write("src/part.ts", `export const key = "${"ghp_"}${"a1B2".repeat(9)}";\n`);
  part.write("README.md", `It lies in ${"/Users"}/ada/work/.\n`);
  const found = privateFiles(publicFiles(part)).toSorted();
  vi.unstubAllEnvs();
  expect(found).toEqual([
    'GUIDE.md says "acme shop". Strangers will read it.',
    "README.md holds the folder of a person. Strangers will read it.",
    "src/part.ts holds a key. Strangers will read it.",
  ]);
});

test("our public address may be said, and nothing that only begins like it", () => {
  vi.stubEnv("FORBIDDEN_WORDS", new URL(identity.public).pathname.split("/")[1]!);
  const found = ["", "/issues", ".git", "-site"].map(
    (rest) => privateIn(`See ${identity.public}${rest} for more.`).length,
  );
  const alone = privateIn(`Made by ${identity.public.split("/").at(-2)}.`);
  vi.unstubAllEnvs();
  expect(found).toEqual([0, 0, 0, 1]);
  expect(alone).toHaveLength(1);
});

test("a package leads to the documentation, whose address may be said and no other beside it", () => {
  const { site } = identity;
  vi.stubEnv("FORBIDDEN_WORDS", new URL(site).host.split(".").slice(-2).join("\\."));
  const found = ["", "/docs", ".", ".example", "-x"].map(
    (rest) => privateIn(`See ${site}${rest}`).length,
  );
  vi.unstubAllEnvs();
  expect(found).toEqual([0, 0, 0, 1, 1]);
  const packed = publicForm("package.json")('{\n  "name": "a",\n  "repository": {}\n}\n');
  expect(JSON.parse(packed)).toEqual({ name: "a", author, homepage: site, repository: {} });
});

const refused = (text: string, file?: string) => privateIn(text, file).length > 0;

test("our pages may name who makes it with one link, and a package as its author", () => {
  const { madeBy, site } = identity;
  const { name, url } = author;
  vi.stubEnv("FORBIDDEN_WORDS", `${name},${new URL(url).host.replaceAll(".", "\\.")}`);
  const packed = publicForm("package.json")('{\n  "name": "a",\n  "repository": {}\n}\n');
  const through = [
    refused(`Made by ${madeBy}.`, "README.md"),
    refused(packed, "package.json"),
    refused(JSON.stringify({ author }), "create/package.json"),
  ];
  const host = new URL(url).host;
  const near = [
    name,
    url,
    `Made by ${name}, ${url}`,
    `[${name}](${url}/)`,
    `[${name}](${url}/team)`,
    `[${name}](${url}.example)`,
    `[${name}](${url.replace("//", "//dock.")})`,
    `[${name}](${url.replace("https", "http")})`,
    `[Our company](${url})`,
    `[${name} team](${url})`,
    `<a href="${url}">${name}</a>`,
    `hello@${host}`,
    `https://dock.${host}`,
    `${site.replace("//", "//old.")}`,
    `${madeBy} and ${name}`,
    `${madeBy}, hello@${host}`,
  ].filter((text) => !refused(text, "README.md"));
  const nearAuthors = [
    JSON.stringify({ author: name }),
    JSON.stringify({ author: { ...author, email: `hello@${host}` } }),
    JSON.stringify({ author: { name, url: `${url}/team` } }),
    JSON.stringify({ author, bugs: `hello@${host}` }),
    JSON.stringify({ contributors: [author] }),
  ].filter((text) => !refused(text, "package.json"));
  const elsewhere = refused(JSON.stringify({ author }), "src/part.ts");
  vi.unstubAllEnvs();
  expect(through).toEqual([false, false, false]);
  expect(near).toEqual([]);
  expect(nearAuthors).toEqual([]);
  expect(elsewhere).toBe(true);
});

test("a release says what changed, without the numbers of changes at home", () => {
  const part = emptyPart();
  part.manifest = { ...part.manifest, version: "0.3.0" };
  part.write(
    "CHANGELOG.md",
    "# What changed\n\n## 0.3.0\n\n- one (#12)\n- two (#13)\n\n## 0.2.0\n\n- old (#1)\n",
  );
  expect(whatChanged(part)).toBe("- one\n- two");
});

test("in public everything bears its public name, and a lockfile fits it", () => {
  const { scope: home, framework, publicPrefix: parts, npm, path } = identity;
  const from = `dlx github:${path}`;
  expect(
    inPublic(
      [
        `import { a } from "${home}/core/door";`,
        `"${framework}": "npm:${home}/${framework}@^1.2.3"`,
        `pnpm create ${home} my-app, or ${home}/create`,
        `pnpm dlx ${home}/${framework} upgrade`,
        `  - "${home}/*"`,
        `${home}:registry=x`,
      ].join("\n"),
    ),
  ).toBe(
    [
      `import { a } from "${parts}core/door";`,
      `"${framework}": "^1.2.3"`,
      `pnpm ${npm ? `create ${framework}` : from} my-app, or create-${framework}`,
      `pnpm ${npm ? `dlx ${framework}` : from} upgrade`,
      `  - "${framework}"\n  - "create-${framework}"\n  - "${parts}*"`,
      `${parts.split("/")[0]}:registry=x`,
    ].join("\n"),
  );
  expect(
    lockfileInPublic(
      `version: '${home}/${framework}@1.0.0(${home}/core@2.0.0)'\n  '${home}/core@2.0.0':`,
    ),
  ).toBe(`version: 1.0.0(${parts}core@2.0.0)\n  '${parts}core@2.0.0':`);
});

test("until npm has them, the copy says which versions go together and hands nothing to npm", () => {
  const { framework, prefix, publicPrefix, npm } = identity;
  const copy = scratchFolder();
  const put = (name: string, version: string, dependencies = {}) => {
    const part = emptyPart();
    part.manifest = { ...part.manifest, name: `${prefix}${name}`, version, dependencies };
    part.write("README.md", `# ${name}\n\n\`\`\`sh\npnpm add ${prefix}${name}\n\`\`\`\n`);
    writePublic(part, copy, () => "sha512-public==");
  };
  put(framework, "1.0.0", { [`${prefix}core`]: "2.0.0" });
  put("core", "2.1.0");
  put("admin", "3.0.0");
  const files = filesIn(copy);
  // The framework was tested with the core before the newest one.
  expect(JSON.parse(String(files.get("packages.json")))).toEqual({
    [framework]: "1.0.0",
    [`${publicPrefix}core`]: "2.0.0",
    [`${publicPrefix}admin`]: "3.0.0",
  });
  const list = String(files.get("packages/README.md"));
  expect(list.match(/^\| \[.+$/gm)?.map((row) => row.split(" | ").slice(0, 2).join(" "))).toEqual([
    `| [${framework}](${framework}) 1.0.0`,
    "| [admin](admin) 3.0.0",
    "| [core](core) 2.1.0",
  ]);
  const page = String(files.get("packages/admin/README.md"));
  expect(page).toMatch(/^<a href=".+<picture>/);
  vi.stubEnv("FORBIDDEN_WORDS", `${author.name},${identity.path.split("/")[0]}`);
  expect(refused(page, "README.md")).toBe(false);
  vi.unstubAllEnvs();
  expect(page.trimEnd().endsWith(`Made by ${identity.madeBy}.`)).toBe(true);
  if (npm) return;
  expect(String(files.get("packages/admin/README.md"))).toContain("aren't on npm yet");
  expect(String(files.get(".github/workflows/release.yml"))).not.toMatch(/npm publish|id-token/);
  expect(String(files.get("start.mjs"))).not.toContain("[[");
});
