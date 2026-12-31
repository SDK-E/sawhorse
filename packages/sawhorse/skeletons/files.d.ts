// What a page may import beside code: styles, pictures, and import.meta.env.
/// <reference types="vite/client" />
// A text in Markdown is a part, `<Terms />`. `about` is what stands between the two lines of `---` above it.
declare module "*.md" {
  export const about: Readonly<Record<string, string>>;
  const Words: () => import("react").ReactElement;
  export default Words;
}
