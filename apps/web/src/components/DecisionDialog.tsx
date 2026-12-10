import { useEffect, useRef, useState } from "react";
import type { AnswerDecisionInput, PlayerDecisionView } from "@dnd/shared";
import Composer from "./Composer";

interface Props {
  decision: PlayerDecisionView;
  open: boolean;
  onMinimize: () => void;
  onAnswer: (input: AnswerDecisionInput) => Promise<unknown>;
}

export default function DecisionDialog({ decision, open, onMinimize, onAnswer }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const [custom, setCustom] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    if (open && !element.open) {
      element.showModal();
      heading.current?.focus();
    } else if (!open && element.open) {
      element.close();
    }
  }, [open]);

  const submit = async (input: AnswerDecisionInput): Promise<boolean> => {
    setSending(true);
    setError(null);
    try {
      await onAnswer(input);
      return true;
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught));
      setSending(false);
      return false;
    }
  };

  return (
    <dialog
      className="decision-dialog"
      ref={dialog}
      aria-labelledby="decision-heading"
      aria-describedby="decision-question"
      onCancel={(event) => {
        event.preventDefault();
        onMinimize();
      }}
    >
      <div className="decision-dialog-header">
        <h2 id="decision-heading" ref={heading} tabIndex={-1}>
          {decision.playerId === null ? "Party decision" : "Your decision"}
        </h2>
        <button type="button" className="ghost-button" onClick={onMinimize}>Minimize</button>
      </div>
      <p id="decision-question" className="decision-question">{decision.question}</p>
      <div className="decision-options">
        {decision.suggestions.map((suggestion, index) => (
          <button key={index} type="button" className="ghost-button" disabled={sending}
            onClick={() => void submit({ kind: "suggestion", index })}>
            {suggestion}
          </button>
        ))}
      </div>
      <div className="decision-actions">
        <button type="button" className="primary-button" disabled={sending} onClick={() => setCustom(true)}>Something else…</button>
        <button type="button" className="ghost-button" disabled={sending} onClick={() => void submit({ kind: "nothing" })}>Do nothing</button>
        <button type="button" className="ghost-button" disabled={sending} onClick={() => void submit({ kind: "pass" })}>Pass</button>
      </div>
      {custom && (
        <Composer
          autoFocus
          disabled={!open}
          sending={sending}
          placeholder="Type or dictate what you want to do…"
          submitLabel="Submit answer"
          onSend={(content) => submit({ kind: "custom", content })}
        />
      )}
      {error && <p className="form-error" role="alert">{error}</p>}
    </dialog>
  );
}
