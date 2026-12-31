import type { Made } from "./run.ts";

/** The answer in its form, or what is wrong with it. */
export async function judge(
  { output: form, check }: Pick<Made, "output" | "check">,
  text: string,
): Promise<Judged> {
  let answer: unknown = text;
  if (form) {
    try {
      answer = JSON.parse(text.replace(/^\s*```(json)?|```\s*$/g, ""));
    } catch {
      return { trouble: "That is no JSON." };
    }
    const { issues, value } = (await form["~standard"].validate(answer)) as {
      value: unknown;
      issues?: { path?: PropertyKey[]; message: string }[];
    };
    if (issues)
      return {
        trouble: issues.map(({ path = [], message }) => `${path.join(".")}: ${message}`).join("\n"),
      };
    answer = value;
  }
  const trouble = await check?.(answer);
  return trouble ? { trouble } : form ? { output: answer } : {};
}
export interface Judged {
  output?: any;
  trouble?: string;
}
