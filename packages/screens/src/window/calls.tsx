import { useState } from "react";
import { Button } from "../button.tsx";
import { Approval } from "../live/approval.tsx";
import { ask, isAsked, isOver, useCall, type Call } from "../live/client.ts";

/** What an agent and its thoughts leave behind, beside what every call has. */
interface Thought {
  text?: string;
  model?: string;
  read?: number;
  written?: number;
  cost?: number;
  failed?: string[];
}

const from = ({ at }: Call): number => Date.parse(at);
const until = ({ ended }: Call): number => (ended ? Date.parse(ended) : Date.now());
const time = (ms: number): string =>
  ms < 1000 ? `${Math.max(0, Math.round(ms))} ms` : `${(ms / 1000).toFixed(1)} s`;
const thoughtOf = ({ output }: Call): Thought =>
  typeof output === "object" && output !== null && "read" in output ? (output as Thought) : {};
/** What an agent was told, or the input as it is. */
const short = (input: unknown, wide?: number): string =>
  input === null
    ? ""
    : ((input as { message?: string }).message ?? JSON.stringify(input, null, wide));

/** What happened, the newest first. Pressing one shows all it did. */
export function Calls({ calls }: { calls: Call[] }) {
  const [open, setOpen] = useState<string>();
  return (
    <>
      <h1>What happens</h1>
      {calls.length === 0 && <p>Nothing yet. Use your page, or try something from the list.</p>}
      {calls.map((call) => (
        <article key={call.id} className="w-call">
          <button
            type="button"
            data-status={call.status}
            aria-expanded={open === call.id}
            onClick={() => setOpen(open === call.id ? undefined : call.id)}
          >
            <i title={call.status} />
            <small>{call.id}</small>
            <span>
              <b>{call.name}</b> <small>{call.trouble ?? short(call.input)}</small>
            </span>
            <small>{new Date(call.at).toLocaleTimeString()}</small>
            <small>{call.ended ? time(until(call) - from(call)) : call.status}</small>
          </button>
          {open === call.id && <Steps id={call.id} />}
        </article>
      ))}
    </>
  );
}

/** All that one call did, each step where it was in the time the whole took. */
export function Steps({ id }: { id: string }) {
  const { tree, saying, load } = useCall(id, "/_dev/calls");
  const [call] = tree;
  if (!call) return null;
  const { model, read = 0, written = 0, cost } = thoughtOf(call);
  const tokens = `${model}, ${(read + written).toLocaleString()} tokens`;
  return (
    <div className="w-steps">
      {tree.filter(isAsked).map((question) => (
        <Approval key={question.id} question={question} onAnswer={load} />
      ))}
      {saying && !isOver(call) && <p>{saying}</p>}
      {model && <p>{cost === undefined ? tokens : `${tokens}, $${cost.toFixed(4)}`}</p>}
      <div>
        {tree.map((one) => (
          <Step key={one.id} one={one} all={tree} />
        ))}
      </div>
      <Facts {...call} />
      {!isOver(call) && (
        <Button variant="ghost" onPress={() => void ask(`/api/calls/${id}/stop`, {}).then(load)}>
          Stop it
        </Button>
      )}
    </div>
  );
}

function Step({ one, all }: { one: Call; all: Call[] }) {
  const [call = one] = all;
  const share = (ms: number) =>
    `${(ms / Math.max(1, ...all.map((each) => until(each) - from(call)))) * 100}%`;
  const took = until(one) - from(one);
  return (
    <details className="w-step" data-status={one.status}>
      <summary>
        <span>{one.name.replace(`${call.name}:`, "")}</span>
        <i>
          <b style={{ insetInlineStart: share(from(one) - from(call)), width: share(took) }} />
        </i>
        <small>{time(took)}</small>
      </summary>
      {one !== call && <Facts {...one} />}
    </details>
  );
}

/** What went in, what came out, or what went wrong. */
function Facts(call: Call) {
  const { text, failed = [] } = thoughtOf(call);
  const gave = text ?? call.output;
  const written = typeof gave === "string" ? gave : JSON.stringify(gave, null, 2);
  return (
    <div className="w-facts">
      {[call.trouble ?? [], failed].flat().map((wrong) => (
        <p key={wrong} className="w-note" data-bad>
          {wrong}
        </p>
      ))}
      {call.input !== null && <pre>{short(call.input, 2)}</pre>}
      {!call.trouble && gave !== null && gave !== "" && <pre>{`→ ${written}`}</pre>}
      {call.who && <small>For {call.who}</small>}
    </div>
  );
}
