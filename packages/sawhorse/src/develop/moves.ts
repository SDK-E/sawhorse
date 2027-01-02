import { nullPlaces } from "./nulls.ts";

/** What `sawhorse upgrade` changes in existing projects, or tells their owner to change. Add a line whenever you change something that projects use. */
export interface Move {
  /** The version that brought it. */
  since: string;
  /** What to look for in the files of a project. Always with `g`. */
  find?: RegExp;
  /** Or a program that reads them all, and says what is the matter with each place. */
  look?: (texts: ReadonlyMap<string, string>) => { file: string; line: number; says: string }[];
  /** What to put in its place. Only when nothing else can be meant. */
  to?: string;
  says: string;
}

export const MOVES: readonly Move[] = [
  {
    since: "0.42.0",
    find: /\.\w+\([^\n]*\bwas: ?["'`]/g,
    says: 'A field\'s name before is said by the model now: changes: { title: "name" } in place of was: "name". See sawhorse docs models.',
  },
  {
    since: "0.42.0",
    find: /<NumberField[^>]*\bcurrency=/g,
    says: "A sum on a page is in whole units, as in a model: 12.5, where it was 1250. Take out what multiplied or divided by 100.",
  },
  {
    since: "0.61.0",
    find: /\bwindow\.(parent|top)\b/g,
    says: 'Other sites can no longer show a page in a frame, unless sawhorse.config.ts names it: frames: ["/box"].',
  },
  {
    since: "0.78.0",
    look: nullPlaces,
    says: "useAsk gives null when there is nothing for this visitor (404, 401, 403, or a question that is refused). Undefined only means that it isn't known yet, and a default like rows = [] doesn't stand in for null. Look at these places. useAsk(…) ?? undefined is as it was.",
  },
];
