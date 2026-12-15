import { useState } from "react";
import type { AnswerDecisionInput, Character, PlayerDecisionView } from "@dnd/shared";
import CharacterActionMenu from "./CharacterActionMenu";
import Composer from "./Composer";
import DecisionCountdown from "./DecisionCountdown";

interface Props {
  decision: PlayerDecisionView;
  character: Character | null;
  hidden: boolean;
  secondsLeft?: number | null;
  onAnswer: (input: AnswerDecisionInput) => Promise<unknown>;
}

export default function DecisionPrompt({ decision, character, hidden, secondsLeft, onAnswer }: Props) {
  const [sending, setSending] = useState(false);
  const [secret, setSecret] = useState(false);
  const [draft, setDraft] = useState<{ text: string; version: number }>();
  const [error, setError] = useState<string | null>(null);
  const canAnswer = !hidden && secondsLeft !== 0;
  const startDraft = (text: string) => {
    setDraft((previous) => ({ text, version: (previous?.version ?? 0) + 1 }));
  };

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

  return (
    <section className="panel decision-card" aria-labelledby="decision-question" hidden={hidden}>
      <div className="decision-question-row">
        <div>
          <p className="eyebrow">Your decision</p>
          <h2 id="decision-question" className="decision-question" tabIndex={-1}>{decision.question}</h2>
        </div>
        <button type="button" className={`ghost-button icon-toggle${secret ? " active" : ""}`}
          aria-label="Send action privately to the DM" aria-pressed={secret}
          disabled={sending || !canAnswer} onClick={() => setSecret(!secret)}>
          <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            {secret ? <>
              <path d="M3 3l18 18M10.6 10.6a2 2 0 0 0 2.8 2.8M9.2 5.4A10 10 0 0 1 12 5c6 0 10 7 10 7a16 16 0 0 1-3.1 3.7M6.1 6.9A17 17 0 0 0 2 12s4 7 10 7a11 11 0 0 0 4.2-1.1" />
            </> : <>
              <path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7-10-7-10-7Z" />
              <circle cx="12" cy="12" r="3" />
            </>}
          </svg>
        </button>
      </div>
      {secondsLeft != null && (
        <p className="decision-timer"><DecisionCountdown seconds={secondsLeft} paused={Boolean(decision.timer && "remainingMs" in decision.timer)} /></p>
      )}
      {secret && <p className="muted small">Your action will go privately to the DM.</p>}
      {decision.suggestions.length > 0 && <div className="decision-options">
        {decision.suggestions.map((suggestion, index) => (
          <button key={index} type="button" className="ghost-button" disabled={sending || !canAnswer}
            onClick={() => void submit({ kind: "suggestion", index: decision.suggestionIndices?.[index] ?? index })}>
            <span>{suggestion}</span><span className="decision-option-arrow" aria-hidden="true">→</span>
          </button>
        ))}
      </div>}
      {!draft && (
        <div className="decision-actions">
          <button type="button" className="ghost-button decision-custom" disabled={sending || !canAnswer}
            onClick={() => startDraft("")}>Choose my own action</button>
        </div>
      )}
      {character && character.hp > 0 && (
        <CharacterActionMenu key={character.id} character={character} disabled={sending || !canAnswer} onChoose={startDraft} />
      )}
      {draft && (
        <Composer
          key={draft.version}
          autoFocus
          initialText={draft.text}
          disabled={!canAnswer}
          sending={sending}
          placeholder="Type or dictate what you want to do…"
          hint={draft.text ? "Add a target or describe what you want to accomplish." : undefined}
          submitLabel={secret ? "Send secret action" : "Submit answer"}
          onSend={(content) => submit({ kind: "custom", content })}
        />
      )}
      <div className="decision-actions decision-skip">
        <button type="button" className="ghost-button" disabled={sending || !canAnswer} onClick={() => void submit({ kind: "nothing" })}>Do nothing</button>
        <button type="button" className="ghost-button" disabled={sending || !canAnswer} onClick={() => void submit({ kind: "pass" })}>Pass</button>
      </div>
      {error && <p className="form-error" role="alert">{error}</p>}
    </section>
  );
}
