import type { Sent } from "./commands/send.ts";
import { dock, repositoryPath } from "./dock.ts";

const RED = "**Red** at ";
const LONGEST = 6000;

interface Comment {
  body: string;
  created_at: string;
}

/** The machine says under the change what is red, so whoever sent it need not open a log. */
export async function reportRed(
  part: string,
  pull: string,
  head: string,
  said: string,
): Promise<void> {
  const body = `${RED}${head}\n\n\`\`\`\n${said.slice(0, LONGEST)}\n\`\`\``;
  await dock("POST", `${repositoryPath(part)}/issues/${pull}/comments`, { body });
}

/** The first thing the machine said was red about a commit since it was sent, or nothing. */
export async function readRed(
  part: string,
  { number, head, since }: Sent,
): Promise<string | undefined> {
  const comments = await dock<Comment[]>(
    "GET",
    `${repositoryPath(part)}/issues/${number}/comments`,
  );
  const said = comments?.find(
    ({ body, created_at: at }) => body.startsWith(RED + head) && new Date(at) >= since,
  );
  return said?.body.split("```")[1]?.trim();
}
