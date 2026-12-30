import { type ChatMessage, limits, type Source, type StreamEvent } from "@stream-desk/contracts";

export type Answer = {
  request: number;
  text: string;
  sources: Source[];
  status: "streaming" | "complete" | "truncated" | "stopped" | "failed";
  error?: string;
};

export type Turn = { id: number; question: string; answer: Answer; previous?: Answer };

export type Action =
  | { type: "ask"; request: number; question: string }
  | { type: "again"; request: number }
  | { type: "event"; request: number; event: StreamEvent }
  | { type: "stop" }
  | { type: "restore" }
  | { type: "reset" };

const pending = (request: number): Answer => ({
  request,
  text: "",
  sources: [],
  status: "streaming",
});

const isFinished = ({ status }: Answer) => status === "complete" || status === "truncated";

function apply(answer: Answer, event: StreamEvent): Answer {
  switch (event.type) {
    case "delta":
      return { ...answer, text: answer.text + event.text };
    case "citations":
      return { ...answer, sources: event.sources };
    case "done":
      return { ...answer, status: event.reason === "length" ? "truncated" : "complete" };
    case "error":
      return { ...answer, status: "failed", error: event.message };
  }
}

function updateLast(turns: Turn[], update: (turn: Turn) => Turn) {
  const last = turns.at(-1);
  return last ? [...turns.slice(0, -1), update(last)] : turns;
}

export function reducer(turns: Turn[], action: Action): Turn[] {
  switch (action.type) {
    case "ask":
      return [
        ...turns,
        { id: action.request, question: action.question, answer: pending(action.request) },
      ];
    case "again":
      return updateLast(turns, (turn) => {
        if (turn.answer.status === "streaming") return turn;
        const previous = isFinished(turn.answer) ? turn.answer : turn.previous;
        return { ...turn, previous, answer: pending(action.request) };
      });
    case "event":
      return updateLast(turns, (turn) => {
        const { answer } = turn;
        if (answer.request !== action.request || answer.status !== "streaming") return turn;
        const next = apply(answer, action.event);
        return { ...turn, answer: next, previous: isFinished(next) ? undefined : turn.previous };
      });
    case "stop":
      return updateLast(turns, (turn) =>
        turn.answer.status === "streaming"
          ? { ...turn, answer: { ...turn.answer, status: "stopped" } }
          : turn,
      );
    case "restore":
      return updateLast(turns, (turn) =>
        turn.previous ? { ...turn, answer: turn.previous, previous: undefined } : turn,
      );
    case "reset":
      return [];
  }
}

export function toHistory(turns: Turn[], question: string): ChatMessage[] {
  const messages: ChatMessage[] = turns.flatMap((turn): ChatMessage[] => {
    const asked: ChatMessage = { role: "user", content: turn.question };
    const text = turn.answer.text.slice(0, limits.answerChars);
    const usable = turn.answer.status !== "failed" && text.trim() !== "";
    return usable ? [asked, { role: "assistant", content: text }] : [asked];
  });
  messages.push({ role: "user", content: question });

  let size = messages.reduce((total, message) => total + message.content.length, 0);
  while (
    messages.length > limits.historyMessages ||
    size > limits.historyChars ||
    messages[0]?.role !== "user"
  ) {
    size -= messages.shift()?.content.length ?? 0;
  }
  return messages;
}
