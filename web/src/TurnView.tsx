import type { Turn } from "./conversation.ts";

type Props = {
  turn: Turn;
  isLast: boolean;
  onAgain: () => void;
  onRestore: () => void;
};

export function TurnView({ turn, isLast, onAgain, onRestore }: Props) {
  const { text, sources, status, error } = turn.answer;
  const finished = status === "complete" || status === "truncated";

  return (
    <li className="turn">
      <h2 className="question">
        <span className="visually-hidden">You asked: </span>
        {turn.question}
      </h2>
      <div className="answer" data-status={status} aria-busy={status === "streaming"}>
        {text && <p className="answer-text">{text}</p>}
        {!text && status === "streaming" && <p className="waiting">Searching the help center…</p>}
        {status === "stopped" && <p className="note">Stopped. This answer is incomplete.</p>}
        {status === "truncated" && (
          <p className="note">Cut off at the length limit. This answer is incomplete.</p>
        )}
        {status === "failed" && (
          <p className="note note-error" role="alert">
            {error}
            {text && " The text above is incomplete."}
          </p>
        )}
        {sources.length > 0 && (
          <div className="sources">
            <h3>Sources</h3>
            <ol>
              {sources.map((source) => (
                <li key={source.id}>
                  <details>
                    <summary>{source.title}</summary>
                    <p>{source.body}</p>
                  </details>
                </li>
              ))}
            </ol>
          </div>
        )}
        {isLast && status !== "streaming" && (
          <div className="actions">
            <button type="button" className="button" onClick={onAgain}>
              {finished ? "Regenerate" : "Retry"}
            </button>
            {turn.previous && (
              <button type="button" className="button" onClick={onRestore}>
                Restore previous answer
              </button>
            )}
          </div>
        )}
      </div>
    </li>
  );
}
