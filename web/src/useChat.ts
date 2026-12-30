import type { ChatMessage } from "@stream-desk/contracts";
import { useEffect, useReducer, useRef } from "react";
import { ChatError, streamChat } from "./api.ts";
import { reducer, toHistory } from "./conversation.ts";

export function useChat() {
  const [turns, dispatch] = useReducer(reducer, []);
  const controller = useRef<AbortController>(null);
  const requests = useRef(0);
  const busy = turns.at(-1)?.answer.status === "streaming";

  useEffect(() => () => controller.current?.abort(), []);

  async function run(request: number, messages: ChatMessage[]) {
    const current = new AbortController();
    controller.current = current;
    try {
      for await (const event of streamChat(messages, current.signal)) {
        dispatch({ type: "event", request, event });
      }
    } catch (error) {
      if (current.signal.aborted) return;
      const message =
        error instanceof ChatError
          ? error.message
          : "The server could not be reached or the connection dropped.";
      dispatch({ type: "event", request, event: { type: "error", message } });
    }
  }

  return {
    turns,
    busy,
    ask(question: string) {
      if (busy) return;
      const request = ++requests.current;
      dispatch({ type: "ask", request, question });
      void run(request, toHistory(turns, question));
    },
    again() {
      const last = turns.at(-1);
      if (busy || !last) return;
      const request = ++requests.current;
      dispatch({ type: "again", request });
      void run(request, toHistory(turns.slice(0, -1), last.question));
    },
    stop() {
      controller.current?.abort();
      dispatch({ type: "stop" });
    },
    restore() {
      dispatch({ type: "restore" });
    },
    reset() {
      controller.current?.abort();
      dispatch({ type: "reset" });
    },
  };
}
