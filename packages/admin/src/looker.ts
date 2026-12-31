import { SawhorseError, type AddOn, type Model } from "sawhorse";

export type Here = Parameters<AddOn["begin"]>[0];
type Answer = NonNullable<Awaited<ReturnType<AddOn["begin"]>>["answer"]>;
export type WhoAsks = Parameters<Answer>[1];

/** Who looks: their id, what they may, and who acts for them. */
export interface Looker {
  who: string;
  agent?: string;
  roles: readonly string[];
}

/** Whoever asks, if they have one of these roles. The key of a program has no business here. */
export async function looking({ machine }: Here, whoAsks: WhoAsks, wanted: readonly string[]) {
  const { who, agent, actions } = await whoAsks();
  if (!who || who.startsWith("guest:"))
    throw new SawhorseError("unauthenticated", "Sign in first.");
  const text = "select sawhorse.roles($1, $2) as roles";
  const [row] = await machine.rows<Looker>(text, [who, agent]);
  const roles = row?.roles ?? [];
  if (actions || !wanted.some((role) => roles.includes(role)))
    throw new SawhorseError("forbidden", `Only for people with the role ${wanted.join(" or ")}.`);
  return { who, roles, ...(agent && { agent }) } satisfies Looker;
}

/** Whether a rule covers every record for this person, whoever it belongs to. Rules in a list of their own only count together. */
export const covers = (rules: Model["read"] | undefined, { roles }: Looker): boolean => {
  const held: string[] = ["everybody", ...roles.map((role) => `role:${role}`)];
  if (roles.includes("user")) held.push("signed-in");
  return [rules ?? "own"].flat().some((some) => [some].flat().every((rule) => held.includes(rule)));
};

type Told = { name: string; who: string | null };
/** Lines of the record with what each call is called, and for whom it was. Mail addresses are for those who see all people anyway. */
export async function told(
  { machine, emailOf }: Here,
  { who, roles }: Looker,
  text: string,
  values: unknown[],
): Promise<(object & { id: string })[]> {
  const lines = await machine.rows<Told & { id: string }>(text, values);
  const words = new Map<string | null, string | undefined>([
    [null, "The project"],
    [who, "You"],
  ]);
  for (const { who: one } of lines)
    if (one && !words.has(one)) words.set(one, roles.includes("admin") ? await emailOf(one) : "");
  return lines.map(({ who: one, ...line }) => ({
    ...line,
    by: words.get(one) || "Somebody else",
    title: titled(line.name),
  }));
}
/** "close-domes" is "Close domes", and "guide:thought 2" is "Thought 2". */
export const titled = (name: string): string => {
  const words = name.split(":").at(-1)!.replaceAll("-", " ");
  return words.charAt(0).toUpperCase() + words.slice(1);
};
