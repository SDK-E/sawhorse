import { useCallback, useEffect, useRef, useState } from "react";
import { useLocale } from "react-aria-components";
import { Act } from "../button.tsx";
import { AgentActivity, ChatInput, ChatMessage } from "../chat.tsx";
import { Column, Row } from "../layout.tsx";
import { useSay, useTheme } from "../provider.tsx";
import { Text } from "../text.tsx";
import { useKinds, wordsOf, useZone, type Said } from "../values.ts";
import { useSending } from "./action.ts";
import { Approval, titleOf } from "./approval.tsx";
import { useAttached } from "./attached.tsx";
import { ask, isAsked, isOver, useCall, type AgentInfo, type Call } from "./client.ts";

export interface ChatProps {
  /** Who one talks to. */
  agent: AgentInfo;
  /** Stands in the empty field. */
  label?: string;
  /** What one may ask, to press instead of writing. Without it: those of the agent. */
  suggestions?: readonly string[];
}
interface Turn {
  id: string;
  message: string;
  files?: readonly string[] | undefined;
}

/** The conversation one is in, kept while the tab is open. */
function useThread(name: string): [string, () => void] {
  const key = `chat:${name}`;
  const make = () => {
    const id = crypto.getRandomValues(new Uint32Array(4)).join("");
    sessionStorage.setItem(key, id);
    return id;
  };
  const [thread, setThread] = useState(() => sessionStorage.getItem(key) ?? make());
  return [thread, () => setThread(make())];
}

/** What was said in this conversation, also after a reload. */
function useTurns(name: string, threadId: string) {
  const [turns, setTurns] = useState<Turn[]>([]);
  useEffect(() => {
    setTurns([]);
    ask<Call[]>(`/api/calls?${new URLSearchParams({ name, threadId })}`).then(
      (calls) => setTurns(calls.map(({ id, input }) => ({ ...(input as Turn), id }))),
      () => {}, // an empty conversation: the next message says what is wrong
    );
  }, [name, threadId]);
  return [turns, setTurns] as const;
}

/** The end of the conversation, and how to get there. */
function useEnd() {
  const end = useRef<HTMLDivElement>(null);
  const down = useCallback(() => {
    void end.current?.scrollIntoView({ block: "end" }); // a promise in new browsers
  }, []);
  return [end, down] as const;
}

const answerOf = (call?: Call) => (call?.output as { text?: string } | null)?.text;

/** Tells a voice what has been said so far. */
function useTold(tell: AnsweredProps["onSay"], saying: string, call?: Call): void {
  const { id } = call ?? {};
  const over = call && isOver(call);
  const text = answerOf(call) ?? saying;
  useEffect(() => (id ? tell?.({ id, text, over: !!over }) : undefined), [tell, id, text, over]);
}

/** Talk to an agent. It shows what it does, asks before what needs a yes, and goes on after a reload. */
export function Chat(props: ChatProps) {
  const { agent, label } = props;
  const { name } = agent;
  const { strings } = useTheme();
  const [threadId, renew] = useThread(name);
  const [turns, setTurns] = useTurns(name, threadId);
  const [text, setText] = useState("");
  const { send, status, loading } = useSending(`/api/agents/${name}`);
  const attached = useAttached(loading);
  const Talk = useKinds()["voice"]?.talk;
  const [said, setSaid] = useState<Said>();
  const [end, down] = useEnd();

  const tell = async (message: string): Promise<void> => {
    setText("");
    // One that still works reads it before its next thought. Files begin a new one.
    const last = attached.sent.length > 0 ? undefined : turns.at(-1);
    const more = last && ask<{ heard: boolean }>(`/api/calls/${last.id}/say`, { message });
    if ((await more?.catch(() => undefined))?.heard) return;
    const input = Promise.all(attached.sent).then((files) => ({ message, threadId, files }));
    const call = await send(input);
    if (!call) return setText(message);
    attached.clear();
    setTurns((before) => [...before, { ...(call.input as Turn), id: call.id }]);
  };
  return (
    <section aria-label={wordsOf(name)} className="s-chat">
      <Column>
        {turns.length === 0 && <Begin {...props} onPick={(one) => void tell(one)} />}
        {turns.map((turn) => (
          <Answered key={turn.id} {...{ agent, turn }} onMove={down} onSay={Talk && setSaid} />
        ))}
        <ChatInput
          {...(label && { label })}
          value={text}
          onChange={setText}
          onSend={() => void tell(text.trim())}
          actions={attached.actions}
          status={status?.urgent ? status : undefined}
        >
          {Talk && <Talk tell={(one) => void tell(one)} said={said} />}
        </ChatInput>
        {attached.field}
        {turns.length > 0 && <Act label={strings.newConversation} onPress={renew} />}
      </Column>
      <div ref={end} />
    </section>
  );
}

/** Before the first word: who it is, and what one may ask. */
function Begin({ agent, onPick, ...given }: ChatProps & { onPick: (text: string) => void }) {
  const { whatCanYouDo } = useTheme().strings;
  const { suggestions = agent.suggestions ?? [whatCanYouDo] } = given;
  const say = useSay();
  return (
    <>
      {agent.description && <Text muted>{say(agent.description)}</Text>}
      <Row>
        {suggestions.map(say).map((one) => (
          <Act key={one} label={one} onPress={() => onPick(one)} />
        ))}
      </Row>
    </>
  );
}

interface AnsweredProps {
  agent: AgentInfo;
  turn: Turn;
  onMove: () => void;
  onSay: ((said: Said) => void) | undefined;
}

/** What was said to it and what it made of that. */
function Answered({ agent, turn, onMove, onSay }: AnsweredProps) {
  const { strings } = useTheme();
  const { locale } = useLocale();
  const timeZone = useZone();
  const say = useSay();
  const { tree, saying, trouble, load } = useCall(turn.id);
  const [call] = tree;
  const asked = tree.filter(isAsked);
  useEffect(() => onMove(), [onMove, tree.length, saying.length]);
  useTold(onSay, saying, call);
  const steps = tree
    .filter(({ id, name, status }) => id !== turn.id && !name.includes(":") && status !== "waiting")
    .map((step) => ({
      text: [say(titleOf(agent.tools, step.name)), step.trouble].filter(Boolean).join(": "),
      status: statusOf(step),
    }));
  const isAtWork = !(call && isOver(call));
  const stop = {
    label: strings.stop,
    onPress: () => void ask(`/api/calls/${turn.id}/stop`, {}).then(load, load),
  };
  const more = tree.filter(({ name, parent }) => parent === turn.id && name.endsWith(":said"));
  const idle = asked.length > 0 ? strings.needsYes : strings.working;
  return (
    <Column gap="sm">
      <ChatMessage
        fromMe
        who={strings.you}
        text={turn.message}
        when={timeOf(call, locale, timeZone)}
      >
        <Sent {...turn} />
      </ChatMessage>
      {more.map(({ id, input }) => (
        <ChatMessage key={id} fromMe who={strings.you} text={String(input)} />
      ))}
      <AgentActivity
        {...(isAtWork && { stop })}
        who={wordsOf(agent.name)}
        text={trouble ?? call?.trouble ?? answerOf(call) ?? (saying || idle)}
        loading={isAtWork && !saying && asked.length === 0}
        steps={steps}
      >
        {asked.map((question) => (
          <Approval key={question.id} {...{ question, tools: agent.tools }} onAnswer={load} />
        ))}
      </AgentActivity>
    </Column>
  );
}

/** A picture that went with it, or a link to another file. */
function Sent({ files = [] }: Turn) {
  const { file: label } = useTheme().strings;
  const Show = useKinds()["image"]?.show;
  const all =
    Show &&
    files.map((id) => <Show key={id} field={{ name: id, label, type: "image" }} value={id} />);
  return files.length > 0 && <Row>{all}</Row>;
}
const timeOf = (call: Call | undefined, locale: string, timeZone: string): string =>
  call ? new Date(call.at).toLocaleTimeString(locale, { timeStyle: "short", timeZone }) : "";
const statusOf = ({ status }: Call) =>
  status === "done" || status === "failed" ? status : ("now" as const);
