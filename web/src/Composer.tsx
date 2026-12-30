import { limits } from "@stream-desk/contracts";
import { type KeyboardEvent, type Ref, type SubmitEvent, useState } from "react";

type Props = {
  ref: Ref<HTMLTextAreaElement>;
  busy: boolean;
  onSend: (question: string) => void;
  onStop: () => void;
};

export function Composer({ ref, busy, onSend, onStop }: Props) {
  const [draft, setDraft] = useState("");
  const remaining = limits.questionChars - draft.length;

  function submit(event: SubmitEvent) {
    event.preventDefault();
    const question = draft.trim();
    if (busy || !question) return;
    setDraft("");
    onSend(question);
  }

  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key !== "Enter" || event.shiftKey) return;
    event.preventDefault();
    if (event.nativeEvent.isComposing || event.keyCode === 229) return;
    event.currentTarget.form?.requestSubmit();
  }

  return (
    <form className="composer" onSubmit={submit}>
      <label className="visually-hidden" htmlFor="question">
        Your question
      </label>
      <div className="composer-row">
        <textarea
          id="question"
          ref={ref}
          rows={1}
          required
          maxLength={limits.questionChars}
          placeholder="Ask about billing, passwords, exports…"
          aria-describedby="composer-hint"
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={onKeyDown}
        />
        {busy ? (
          <button key="stop" type="button" className="button button-primary" onClick={onStop}>
            Stop
          </button>
        ) : (
          <button key="send" type="submit" className="button button-primary">
            Send
          </button>
        )}
      </div>
      <p id="composer-hint" className={remaining < 200 ? "hint" : "hint hint-keys"}>
        {remaining < 200
          ? `${remaining} characters left`
          : "Enter sends, Shift+Enter adds a line, Esc stops an answer"}
      </p>
    </form>
  );
}
