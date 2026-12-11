import { useEffect, useRef, useState } from "react";
import type { AnswerDecisionInput, PlayerDecisionView } from "@dnd/shared";
import Composer from "./Composer";
import DecisionCountdown from "./DecisionCountdown";

interface Props {
  decision: PlayerDecisionView;
  open: boolean;
  status: string;
  secondsLeft?: number | null;
  onMinimize: () => void;
  onAnswer: (input: AnswerDecisionInput) => Promise<unknown>;
}

export default function DecisionDialog({ decision, open, status, secondsLeft, onMinimize, onAnswer }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const [custom, setCustom] = useState(false);
  const [sending, setSending] = useState(false);
  const [secret, setSecret] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const canAnswer = open && secondsLeft !== 0;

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
    if (!canAnswer || sending) return false;
    setSending(true);
    setError(null);
    try {
      await onAnswer(input.kind === "custom" || input.kind === "suggestion" ? { ...input, secret } : input);
      return true;
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught));
      setSending(false);
      return false;
    }
  };

  const answerForm = (
    <>
      <div className="decision-question-row">
        <p id="decision-question" className="decision-question">{decision.question}</p>
        <button type="button" className={`ghost-button icon-toggle${secret ? " active" : ""}`}
          aria-label="Send action privately to the DM" aria-pressed={secret}
          title={secret ? "Private to the DM. Click to share with the table." : "Shared with the table. Click to make private."}
          disabled={sending || !canAnswer} onClick={() => setSecret(!secret)}>
          <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            <rect x="5" y="10" width="14" height="10" rx="2" />
            <path d={secret ? "M8 10V7a4 4 0 0 1 8 0v3" : "M8 10V7a4 4 0 0 1 7.6-1.7"} />
            <path d="M12 14v2" />
          </svg>
        </button>
      </div>
      {secondsLeft != null && (
        <p><DecisionCountdown seconds={secondsLeft} paused={Boolean(decision.timer && "remainingMs" in decision.timer)} /></p>
      )}
      {!decision.automatic && <p className="muted small" role="status">{status}</p>}
      {secret && <p className="muted small">Your action will go privately to the DM.</p>}
      <div className="decision-options">
        {decision.suggestions.map((suggestion, index) => (
          <button key={index} type="button" className="ghost-button" disabled={sending || !canAnswer}
            onClick={() => void submit({ kind: "suggestion", index })}>
            {suggestion}
          </button>
        ))}
      </div>
      <div className="decision-actions">
        {!decision.automatic && !custom && (
          <button type="button" className="primary-button" disabled={sending || !canAnswer} onClick={() => setCustom(true)}>Something else…</button>
        )}
        <button type="button" className="ghost-button" disabled={sending || !canAnswer} onClick={() => void submit({ kind: "nothing" })}>Do nothing</button>
        <button type="button" className="ghost-button" disabled={sending || !canAnswer} onClick={() => void submit({ kind: "pass" })}>Pass</button>
      </div>
      {(custom || decision.automatic) && (
        <Composer
          autoFocus={!decision.automatic}
          disabled={!canAnswer}
          sending={sending}
          placeholder="Type or dictate what you want to do…"
          submitLabel={secret ? "Send secret action" : "Submit answer"}
          onSend={(content) => submit({ kind: "custom", content })}
        />
      )}
      {error && <p className="form-error" role="alert">{error}</p>}
    </>
  );

  if (decision.automatic) return <section className="panel" aria-labelledby="decision-question">{answerForm}</section>;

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
          {decision.scene ?? (decision.playerId === null ? "Party decision" : "Your decision")}
        </h2>
        <button type="button" className="ghost-button" onClick={onMinimize}>Minimize</button>
      </div>
      {answerForm}
    </dialog>
  );
}
