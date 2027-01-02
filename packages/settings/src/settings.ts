import { SawhorseError, type AddOn } from "sawhorse";
import { answers, type One } from "./answers.ts";
import { changing } from "./change.ts";
import type { Line } from "./counts.ts";
import { Setting, type Finds } from "./setting.ts";

export type Here = Parameters<AddOn["begin"]>[0];

/** What an owner may say about it. Nothing is needed. */
export interface SettingsOptions {
  /** Who changes them: people with one of these roles. Without it: `["admin"]`. */
  roles?: readonly string[];
  /** What there is to choose from, for words of your own in `by`: `{ plan: ["free", "pro"] }`. */
  choices?: Readonly<Record<string, readonly string[]>>;
  /** What you know of whoever asks: `{ country: ({ person }) => countries.get(person) }`. All that may differ by person or company may then differ by it too. */
  find?: Finds;
}
const PAGE = "@sdk-e/sawhorse-settings/page";

/** Gives a file of settings to the project: `addOns: [settings(all)]` after `import * as all from "./src/settings.ts"`. */
export const settings = (
  all: Readonly<Record<string, unknown>>,
  { roles = ["admin"], choices = {}, find = {} }: SettingsOptions = {},
): AddOn => ({
  name: "settings",
  pages: { "/admin/settings": PAGE, "/admin/settings/:name": PAGE },
  async begin(here) {
    const made = new Map<string, Setting>();
    const whole = Object.entries(all as Record<string, One>).flatMap(([name, one]) =>
      one?.options ? Object.assign(one, { name }) : [],
    );
    for (const one of whole) if (one instanceof Setting) made.set(one.name, knowing(one, find));
    if (made.size === 0) throw new SawhorseError("not_configured", "settings(…) got no settings.");
    // Here, and not once all is ready: the schedule of a job may be a setting, and is looked at before that.
    await follow(here.machine, [...made.values()]);
    return {
      things: changing(here, made, roles),
      answer: answers(here, made, whole, { roles, choices, find }),
    };
  },
});

/** What is found weighs less than what was said about the company or the person itself. */
function knowing(one: Setting, find: Finds): Setting {
  const { by } = one.options;
  const some = by.includes("person") || by.includes("organization") ? Object.keys(find) : [];
  one.options.by = [...new Set([...some, ...by])];
  return Object.assign(one, { find });
}

const ALL = `select id, setting, value, usual, whom, share, reason, by, back,
    extract(epoch from "from")::float * 1000 as "from", extract(epoch from until)::float * 1000 as until
  from setting_change order by setting_change."from" desc, created desc`;
const followed = new WeakMap<Here["machine"], () => void>();
/** Reads them all, and again whenever one changed. While the database is away, what was read last stays. */
async function follow(machine: Here["machine"], all: readonly Setting[]): Promise<void> {
  const called = new Map(
    all.flatMap((one) => [[one.name, one] as const, [one.options.was, one] as const]),
  );
  const read = async (): Promise<void> => {
    // At the very first start there is no table yet, so nobody changed anything.
    const [table] = await machine.rows("select 1 where to_regclass('setting_change') is not null");
    const lines = table ? await machine.rows<Line>(ALL) : [];
    const by = Map.groupBy(lines, ({ setting }) => called.get(setting));
    for (const one of all) one.take(by.get(one) ?? []);
  };
  // One after the other: what was asked for earlier must not arrive later. Many changes at once are read once.
  let [under, asked] = [read(), false];
  const first = under;
  const moved = (): void => {
    if (asked) return;
    asked = true;
    under = under
      .catch(() => {})
      .then(() => ((asked = false), read()))
      .catch(() => void setTimeout(moved, 1000).unref());
  };
  // While one builds, the project begins again after each change of a file.
  followed.get(machine)?.();
  followed.set(machine, machine.listen("model:setting-change", moved));
  await first;
}
