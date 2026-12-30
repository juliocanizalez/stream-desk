import { useEffect, useRef, useState } from "react";
import type { Answer } from "./conversation.ts";

export const completeSentences = (text: string) => text.match(/^[\s\S]*(?:[.!?]\s|\n)/)?.[0] ?? "";

function closing({ status, sources }: Answer) {
  if (status === "stopped") return "Answer stopped. Any partial text is kept.";
  if (status === "truncated") return "Answer cut off at the length limit.";
  if (status === "failed") return "";
  const count = sources.length === 1 ? "1 source" : `${sources.length} sources`;
  return sources.length > 0 ? `Answer complete. ${count} listed.` : "Answer complete.";
}

export function Announcer({ answer }: { answer: Answer | undefined }) {
  const [lines, setLines] = useState<{ id: number; text: string }[]>([]);
  const progress = useRef({ request: 0, spoken: 0, closed: false, line: 0 });

  useEffect(() => {
    const seen = progress.current;
    if (!answer) {
      seen.request = 0;
      setLines([]);
      return;
    }
    const streaming = answer.status === "streaming";
    const additions: string[] = [];
    if (seen.request !== answer.request) {
      Object.assign(seen, { request: answer.request, spoken: 0, closed: false });
      if (streaming) additions.push("Looking up an answer.");
    }
    if (seen.closed) return;
    const rest = answer.text.slice(seen.spoken);
    const chunk = streaming ? completeSentences(rest) : rest;
    seen.spoken += chunk.length;
    seen.closed = !streaming;
    additions.push(chunk.trim(), streaming ? "" : closing(answer));
    const added = additions.filter(Boolean).map((text) => ({ id: ++seen.line, text }));
    if (added.length > 0) setLines((current) => [...current, ...added].slice(-8));
  }, [answer]);

  return (
    <div className="visually-hidden" role="log" aria-live="polite" aria-label="Answer updates">
      {lines.map((line) => (
        <p key={line.id}>{line.text}</p>
      ))}
    </div>
  );
}
