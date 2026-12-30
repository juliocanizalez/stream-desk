import {
  type ChatMessage,
  type StreamEvent,
  serverInfoSchema,
  streamEventSchema,
} from "@stream-desk/contracts";
import { createSseParser, type SseMessage } from "./sse.ts";

export class ChatError extends Error {}

const knownEvents = new Set<string>(
  streamEventSchema.options.map((option) => option.shape.type.value),
);

function toStreamEvent({ event, data }: SseMessage): StreamEvent | undefined {
  if (!knownEvents.has(event)) return undefined;
  try {
    return streamEventSchema.parse({ ...JSON.parse(data), type: event });
  } catch {
    throw new ChatError("The server sent an unreadable response.");
  }
}

export async function* streamChat(messages: ChatMessage[], signal: AbortSignal) {
  const response = await fetch("/api/chat", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ messages }),
    signal,
  });
  if (!response.ok || !response.body) {
    const body = await response.json().catch(() => undefined);
    throw new ChatError(body?.message ?? `The request failed with status ${response.status}.`);
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  const parse = createSseParser();
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      for (const message of parse(decoder.decode(value, { stream: true }))) {
        const event = toStreamEvent(message);
        if (!event) continue;
        yield event;
        if (event.type === "done" || event.type === "error") return;
      }
    }
    throw new ChatError("The connection was lost before the answer finished.");
  } finally {
    reader.cancel().catch(() => {});
  }
}

export async function fetchInfo(signal: AbortSignal) {
  const response = await fetch("/api/info", { signal });
  return serverInfoSchema.parse(await response.json());
}
