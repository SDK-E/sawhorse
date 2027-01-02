import { tool, z, type Action } from "sawhorse";
import { isOneOf } from "./gate.ts";
import { Visits } from "./visits.ts";

/** Your own sites, and which browser it takes. */
export interface BrowserOptions {
  /** Your own sites, as `shop.example`, `*.shop.example` or `localhost:3000`. There it opens, presses and types without asking, and they may stand inside your network. */
  sites?: readonly string[];
  /** How many pages may be open at once, one for each answer. More wait. Left out: 4. */
  pages?: number;
  /** Where Chrome or Chromium lies. Left out: where it usually lies. */
  program?: string;
  /** The language sites are asked for. Left out: `en`. */
  language?: string;
}

const PAGE = `You get what stands on the page. A part you can press or fill has a \`ref\`, and a link its address. When \`more\` isn't 0, go on with read-page.`;
const aPage = z.url({ protocol: /^https?$/ });

const someSteps = z
  .array(
    z.object({
      do: z.enum(["press", "type", "choose", "enter"]),
      name: z.string().describe("The words on the part, or empty when it has none"),
      ref: z.string().regex(/^\w+$/).describe("As in [ref=e12]: e12"),
      text: z.string().optional().describe("What to type or choose"),
    }),
  )
  .min(1)
  .max(20);

/** Tools with which an agent opens pages of the web, reads them, presses and types. */
export function browser({
  sites = [],
  pages = 4,
  program,
  language = "en",
}: BrowserOptions = {}): readonly [Action, Action, Action] {
  const visits = new Visits({ sites, most: pages, program, language });
  const open = tool({
    name: "open-page",
    description: `Opens an address of the web in a browser. ${PAGE} Open only what you need for the question.`,
    effect: "read",
    untrusted: true,
    // An address can carry out what was read before. A link that stood on a page carries nothing new.
    leaves: ({ address }, answer) => !isOneOf(sites, address) && !visits.of(answer)?.knows(address),
    inputSchema: z.object({ address: aPage }),
    execute: ({ address }, { id, parent }) =>
      visits.in(parent ?? id, (visit) => visit.open(address)),
  });
  const read = tool({
    name: "read-page",
    description: "Reads on in the page that is open.",
    effect: "read",
    untrusted: true,
    inputSchema: z.object({
      from: z.int().min(0).describe("From which letter on. The first part ends at 12000"),
    }),
    execute: ({ from }, { id, parent }) => visits.in(parent ?? id, (visit) => visit.read(from)),
  });
  const use = tool({
    name: "use-page",
    description: `Presses, types and chooses on the page that is open, several steps in a row. \`name\` is what stands on the part, exactly as you read it. ${PAGE} Never type a password or the number of a card.`,
    effect: "send",
    untrusted: true,
    leaves: (_, answer) => !visits.of(answer)?.isTrusted(),
    inputSchema: z.object({
      address: aPage.describe("The page that is open"),
      steps: someSteps,
    }),
    execute: ({ address, steps }, { id, parent }) =>
      visits.in(parent ?? id, (visit) => visit.use(address, steps)),
  });
  return [open, read, use];
}
