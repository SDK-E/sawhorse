import { createHash } from "node:crypto";
import type { AssistantContent, ModelMessage } from "ai";

/** A maker gets its own messages back as they were, with what it signed. Of another's it gets the words and the calls, with numbers every maker takes. */
export function plainFor(provider: string, messages: ModelMessage[]): ModelMessage[] {
  const others = new Set<string>();
  const short = (id: string): string =>
    others.has(id)
      ? BigInt(`0x${createHash("sha256").update(id).digest("hex")}`)
          .toString(36)
          .slice(0, 9)
      : id;
  const plain = (content: Exclude<AssistantContent, string>) =>
    content.flatMap((part): typeof content => {
      if (part.type === "text") return [{ type: part.type, text: part.text }];
      if (part.type !== "tool-call" || part.providerExecuted) return [];
      const { type, toolName, input, toolCallId } = part;
      others.add(toolCallId);
      return [{ type, toolName, input, toolCallId: short(toolCallId) }];
    });
  return messages.flatMap((message): ModelMessage[] => {
    if (message.role === "tool") {
      const content = message.content.map((part) =>
        "toolCallId" in part ? { ...part, toolCallId: short(part.toolCallId) } : part,
      );
      return [{ role: message.role, content }];
    }
    const { role, content, providerOptions } = message;
    const isOwn = providerOptions?.["sawhorse"]?.["by"] === provider;
    if (role !== "assistant" || isOwn || typeof content === "string") return [message];
    const words = plain(content);
    return words.length > 0 ? [{ role, content: words }] : [];
  });
}
