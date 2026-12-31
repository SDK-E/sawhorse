import { Column } from "../layout.tsx";
import { useSay, useTheme } from "../provider.tsx";
import { Select } from "../select.tsx";
import { StatusText } from "../status.tsx";
import { useSending } from "./action.ts";
import { titleOf } from "./approval.tsx";
import type { AgentInfo } from "./client.ts";
import { useList } from "./list.ts";

interface Chosen {
  tool: string;
  may: string;
}
type Mine = (options: { where: { agent: string } }) => Promise<Chosen[]>;
const list: Mine = async () => []; // the server has the real one
const CHOICE = { name: "agent-choice", list };

/** What this person lets an agent do: at once, after a question, or never. What the project itself asks about it asks in any case. */
export function AgentChoices({ agent: { name, tools = {} } }: { agent: AgentInfo }) {
  const { strings } = useTheme();
  const say = useSay();
  const { rows } = useList(CHOICE, { where: { agent: name } });
  const { send, status } = useSending("/api/actions/choose-agent-tool");
  const options = (["allow", "ask", "deny"] as const).map((value) => ({
    value,
    label: strings[value],
  }));
  return (
    <Column>
      {Object.keys(tools).map((tool) => (
        <Select
          key={tool}
          label={say(titleOf(tools, tool))}
          options={options}
          value={rows.find((one) => one.tool === tool)?.may ?? "allow"}
          onChange={(may) => void send({ agent: name, tool, may })}
        />
      ))}
      <StatusText status={status?.urgent ? status : undefined} />
    </Column>
  );
}
