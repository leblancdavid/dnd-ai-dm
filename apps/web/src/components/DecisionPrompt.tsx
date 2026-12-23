import { useState, type ReactNode } from "react";
import type { AnswerDecisionInput, Character, PlayerDecisionView } from "@dnd/shared";
import CharacterActionMenu from "./CharacterActionMenu";
import Composer from "./Composer";
import DecisionCountdown from "./DecisionCountdown";
import { characterWeapon } from "@dnd/rules-engine";
import { decisionDestination, SKILL_LABELS } from "@dnd/shared";

export function DepartureIcon() {
  return <svg className="departure-icon" viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"
    fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
    <circle cx="10" cy="3.5" r="1.9" fill="currentColor" stroke="none" />
    <path d="m3 12 2-4 4-1 3 4h3M9 7l-2 7 5 3 1 5M7 14l-2 5-3 2M15 6h7m-3-3 3 3-3 3" />
  </svg>;
}

// Group only the rendered buttons. Submissions keep their original server
// indices, including audience-filtered choices and prepared actions.
export function DecisionOptions({choices,extras=[],children,compact=true}:{
  choices:ReactNode[];extras?:ReactNode[];children?:ReactNode;compact?:boolean;
}) {
  const count=compact ? Math.min(3,choices.length) : choices.length;
  const more=[...choices.slice(count),...extras];
  return <div className="decision-options">
    {choices.slice(0,count)}
    {more.length>0 && <details className="decision-more">
      <summary>More actions ({more.length})</summary>
      <div>{more}</div>
    </details>}
    {children}
  </div>;
}

interface Props {
  guided: boolean;
  decision: PlayerDecisionView;
  character: Character | null;
  hidden: boolean;
  secondsLeft?: number | null;
  onAnswer: (input: AnswerDecisionInput) => Promise<unknown>;
}

export default function DecisionPrompt({ decision, character, guided, hidden, secondsLeft, onAnswer }: Props) {
  const [sending, setSending] = useState(false);
  const [step, setStep] = useState(0);
  const [draft, setDraft] = useState<{ text: string; version: number }>();
  const [error, setError] = useState<string | null>(null);
  const canAnswer = !hidden && secondsLeft !== 0;
  // Keep original positions for skill previews and audience-filtered submissions.
  const choices = decision.suggestions.map((suggestion, index) => ({
    suggestion, index, skill: decision.suggestionSkills?.[index],
  })).filter(({ suggestion, skill }) => skill || !/^wait(?:\s+here)?[.!]?$/i.test(suggestion.trim()));
  const nearby = decision.nearby;
  const options = choices.filter(({suggestion,skill})=>skill || !nearby?.options.some(o=>o.action==="look" && o.text===suggestion))
    .map(({ suggestion, index, skill }) => ({
    text: suggestion, check: skill && SKILL_LABELS[skill], travelHint:decision.suggestionTravelHints?.[index],
    input: { kind: "suggestion", index: decision.suggestionIndices?.[index] ?? index } as AnswerDecisionInput,
    key: `suggestion:${index}`, leaving: !!decisionDestination(suggestion, "suggestion"),
  }));
  const extras = (nearby?.options ?? []).map(({ action, text, check }) => ({
    text, check, input: { kind: "explore" as const, action }, key: action, leaving: false, travelHint:undefined,
  }));
  const compact=!nearby?.active && !decision.timer && !decision.firstChoice && decision.playerId===null;
  if(!compact || !options.length) options.push(...extras.splice(0));
  const shortMenu = !nearby?.active && decision.playerId === null && options.length > 0 && options.length < 4;
  const startDraft = (text: string) => {
    setDraft((previous) => ({ text, version: (previous?.version ?? 0) + 1 }));
  };

  const submit = async (input: AnswerDecisionInput): Promise<boolean> => {
    if (!canAnswer || sending) return false;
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

  const wait = <button type="button" className="ghost-button" disabled={sending || !canAnswer}
    onClick={() => void submit({ kind: "nothing" })}>Wait here</button>;
  const pass = <button type="button" className="ghost-button" disabled={sending || !canAnswer}
    onClick={() => void submit({ kind: "pass" })}>Pass</button>;
  const custom = <button type="button" className="ghost-button decision-custom" disabled={sending || !canAnswer}
    onClick={() => startDraft("")}>Choose my own action</button>;
  const showPass = shortMenu && options.length <= 2;
  const showCustom = shortMenu && options.length === 1;
  const button=({ key, text, input, check, leaving, travelHint }:typeof options[number])=>(
    <button key={key} type="button" className="ghost-button" disabled={sending || !canAnswer}
      onClick={() => void submit(input)}>
      <span>{text}
        {input.kind==="explore" && !nearby?.active && input.action!=="look" &&
          <small className="decision-check">Optional exploration</small>}
        {travelHint && <small className="decision-check">{travelHint}</small>}
        {leaving && <small className="decision-departure"><DepartureIcon />May leave this area</small>}
        {check && <small className="decision-check">{check} check required{character?.skills.some(skill=>SKILL_LABELS[skill]===check) && " · Proficient"}</small>}
      </span>
      <span className="decision-option-arrow" aria-hidden="true">→</span>
    </button>
  );
  return (
    <section className="panel decision-card" aria-labelledby="decision-question" hidden={hidden}>
      <div className="decision-question-row">
        <div>
          <p className="eyebrow">Your decision</p>
          <h2 id="decision-question" className="decision-question" tabIndex={-1}>{decision.question}</h2>
          {decision.firstChoice && <p className="muted small">{decision.suggestions.includes("Step away")
            ? "The first player to accept pays the cost for the party. Step away to leave the choice to someone else."
            : "One move at a time. The first player to choose a suggestion acts."}</p>}
        </div>
      </div>
      {secondsLeft != null && (
        <p className="decision-timer"><DecisionCountdown seconds={secondsLeft} paused={Boolean(decision.timer && "remainingMs" in decision.timer)} /></p>
      )}
      {character && <details className="turn-guide">
        <summary>Guide me through a turn</summary>
        <p>{step + 1} of 3 · {step === 0 ? "Read the question. Decide what your hero wants to accomplish."
          : step === 1 ? `Try a trained skill (${character.skills.map(skill => SKILL_LABELS[skill]).join(", ") || "check your sheet"}) or describe how you use your ${characterWeapon(character).name}.`
          : guided ? "Choose a suggested action, wait or pass. If a check is listed, wait for the narrator to ask for the roll."
          : "A suggested answer sends immediately. For your own idea, write it below and submit. Wait for the narrator to ask for a roll."}</p>
        <button type="button" className="chip" onClick={event => {
          if (step === 2) event.currentTarget.closest("details")!.open = false;
          setStep((step + 1) % 3);
        }}>{step === 2 ? "Got it" : "Next tip"}</button>
      </details>}
      {nearby?.active && <p>This search is optional. Join in or wait for the others.</p>}
      {options.length > 0 && <DecisionOptions choices={options.map(button)} extras={extras.map(button)} compact={compact}>
        {shortMenu && wait}
        {showPass && pass}
        {!guided && showCustom && !draft && custom}
      </DecisionOptions>}
      {!nearby?.active && !guided && !draft && !showCustom && (
        <div className="decision-actions">
          {custom}
        </div>
      )}
      {!nearby?.active && !guided && character && character.hp > 0 && (
        <CharacterActionMenu key={character.id} character={character} disabled={sending || !canAnswer} onChoose={startDraft} />
      )}
      {!nearby?.active && !guided && draft && (
        <Composer
          key={draft.version}
          autoFocus
          initialText={draft.text}
          disabled={!canAnswer}
          sending={sending}
          placeholder="Type or dictate what you want to do…"
          hint={draft.text ? "Add a target or describe what you want to accomplish." : undefined}
          submitLabel="Submit answer"
          onSend={(content) => submit({ kind: "custom", content })}
        />
      )}
      {!showPass && <div className="decision-actions decision-skip">
        {!shortMenu && wait}
        {pass}
      </div>}
      {error && <p className="form-error" role="alert">{error}</p>}
    </section>
  );
}
