import { useState } from "react";
import { ConfirmButtons } from "../button.tsx";
import { Column } from "../layout.tsx";
import { DescriptionList, Value } from "../list.tsx";
import { useSay, useTheme } from "../provider.tsx";
import { Text } from "../text.tsx";
import { wordsOf } from "../values.ts";
import type { Visit } from "../visit.ts";
import { useSending } from "./action.ts";
import type { AgentInfo, Call, ToolInfo } from "./client.ts";

/** What a tool is called, in plain words. */
export const titleOf = (tools: AgentInfo["tools"] = {}, tool: string): string =>
  (tools[tool] as ToolInfo | undefined)?.title ?? wordsOf(tool);

/** What it was given: each with its label, drawn as its kind of field. */
const factsOf = (say: Visit["say"], { fields = [] }: ToolInfo = {}, input: unknown) =>
  Object.entries(typeof input === "object" ? (input ?? {}) : { "": input }).map(([name, value]) => {
    const known = fields.find((one) => one.name === name);
    const field = known ?? { name, label: wordsOf(name), type: "" };
    return [say(field.label), <Value key={name} {...{ field, value }} />] as const;
  });

export interface ApprovalProps {
  /** The call that waits for a person. */
  question: Call;
  tools?: AgentInfo["tools"];
  onAnswer: () => Promise<void>;
}

/** Something waits for a person's yes: what it is, what it was given, and two buttons. */
export function Approval({ question, tools, onAnswer }: ApprovalProps) {
  const { strings } = useTheme();
  const say = useSay();
  const [said, setSaid] = useState<boolean>();
  const { send, loading, status } = useSending(`/api/calls/${question.id}/answer`);
  const [tool = "", why = ""] = question.name.split(":");
  // What a workflow calls its question says more than the name of the workflow.
  const own = /^(ask|again|stranger|)$/.test(why) ? "" : `: ${wordsOf(why).toLowerCase()}`;
  const answer = (yes: boolean) => ({
    label: yes ? strings.doIt : strings.no,
    loading: loading && said === yes,
    onPress: () => {
      setSaid(yes);
      void send({ yes }).then((sent) => sent && onAnswer());
    },
  });
  return (
    <Column gap="sm">
      <Text strong>{say(question.question ?? titleOf(tools, tool) + own)}</Text>
      {why === "again" && <Text>{strings.mayBeDone}</Text>}
      {why === "stranger" && <Text>{strings.strangers}</Text>}
      <DescriptionList items={factsOf(say, tools?.[tool], question.input)} />
      <ConfirmButtons confirm={answer(true)} cancel={answer(false)} status={status} />
    </Column>
  );
}
