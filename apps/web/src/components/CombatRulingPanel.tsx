import { useState } from "react";
import {
  ABILITIES,
  ABILITY_LABELS,
  CombatRulingInputSchema,
  DamageTypeSchema,
  SKILLS,
  SKILL_LABELS,
  type Combatant,
  type CombatProposal,
  type CombatRulingDraft,
  type CombatRulingInput,
} from "@dnd/shared";

interface Props {
  proposal: CombatProposal;
  actorName: string;
  targets: Combatant[];
  disabled: boolean;
  onResolve: (input: CombatRulingInput) => void;
  onSuggest?: () => Promise<CombatRulingDraft>;
}

export default function CombatRulingPanel({ proposal, actorName, targets, disabled, onResolve, onSuggest }: Props) {
  const [draft, setDraft] = useState<CombatRulingDraft>({
    kind: "check", ability: "str", skill: null, dc: 15, spendAction: true, success: "", failure: "",
  });
  const [withDamage, setWithDamage] = useState(false);
  const [suggesting, setSuggesting] = useState(false);
  const [suggestion, setSuggestion] = useState<CombatRulingDraft | null>(null);
  const [error, setError] = useState("");
  const rolls = draft.kind !== "ruling";
  const useSkill = draft.kind === "check" && draft.skill !== null;

  return (
    <section className="panel" aria-label="Pending combat proposal">
      <header className="panel-head"><h2>Rule on {actorName}’s action</h2></header>
      <p>{proposal.content}</p>
      {onSuggest && !suggestion && (
        <button type="button" className="ghost-button" disabled={disabled || suggesting} onClick={async () => {
          setSuggesting(true);
          setError("");
          try {
            setSuggestion(await onSuggest());
          } catch (cause) {
            setError(cause instanceof Error ? cause.message : "Couldn't get a ruling suggestion.");
          } finally {
            setSuggesting(false);
          }
        }}>{suggesting ? "Drafting…" : "Ask AI for a draft"}</button>
      )}
      {suggestion && (
        <button type="button" className="ghost-button" disabled={disabled} onClick={() => {
          setDraft(suggestion);
          setSuggestion(null);
        }}>Fill form with AI draft</button>
      )}
      <form onSubmit={(event) => {
        event.preventDefault();
        const fields = new FormData(event.currentTarget);
        const input = CombatRulingInputSchema.safeParse({
          ...draft,
          id: proposal.id,
          failure: rolls ? draft.failure : draft.success,
          damage: withDamage ? {
            targetId: fields.get("targetId"),
            amount: Number(fields.get("amount")),
            type: fields.get("damageType"),
            on: rolls ? fields.get("damageOn") : "success",
          } : undefined,
        });
        if (!input.success) {
          setError("Enter an outcome for each applicable result and check the DC and damage fields.");
          return;
        }
        setError("");
        onResolve(input.data);
      }}>
        <fieldset disabled={disabled}>
          <label className="field">
            <span>Resolution</span>
            <select value={draft.kind} onChange={(event) => {
              const kind = event.target.value as CombatRulingDraft["kind"];
              setDraft({ ...draft, kind, spendAction: kind !== "save" });
            }}>
              <option value="check">Ability check</option>
              <option value="save">Saving throw</option>
              <option value="ruling">No roll</option>
            </select>
          </label>
          {draft.kind === "check" && (
            <label className="field">
              <span>Skill</span>
              <select value={draft.skill ?? ""} onChange={(event) =>
                setDraft({ ...draft, skill: (event.target.value || null) as CombatRulingDraft["skill"] })}>
                <option value="">No skill</option>
                {SKILLS.map((skill) => <option key={skill} value={skill}>{SKILL_LABELS[skill]}</option>)}
              </select>
            </label>
          )}
          {rolls && !useSkill && (
            <label className="field">
              <span>Ability</span>
              <select value={draft.ability} onChange={(event) =>
                setDraft({ ...draft, ability: event.target.value as CombatRulingDraft["ability"] })}>
                {ABILITIES.map((ability) => <option key={ability} value={ability}>{ABILITY_LABELS[ability]}</option>)}
              </select>
            </label>
          )}
          {rolls && (
            <label className="field">
              <span>Base DC</span>
              <input type="number" min={1} max={30} value={draft.dc || ""} required
                onChange={(event) => setDraft({ ...draft, dc: Number(event.target.value) })} />
            </label>
          )}
          <label className="field">
            <span>{rolls ? "On success" : "Outcome"}</span>
            <input value={draft.success} maxLength={300} required
              onChange={(event) => setDraft({ ...draft, success: event.target.value })} />
          </label>
          {rolls && (
            <label className="field">
              <span>On failure</span>
              <input value={draft.failure} maxLength={300} required
                onChange={(event) => setDraft({ ...draft, failure: event.target.value })} />
            </label>
          )}
          <p><label>
            <input type="checkbox" checked={draft.spendAction}
              onChange={(event) => setDraft({ ...draft, spendAction: event.target.checked })} /> Spend the hero’s action
          </label></p>
          <p><label>
            <input type="checkbox" checked={withDamage} onChange={(event) => setWithDamage(event.target.checked)} /> Apply damage
          </label></p>
          {withDamage && <>
            {rolls && (
              <label className="field">
                <span>Apply damage on</span>
                <select name="damageOn" defaultValue="success">
                  <option value="success">Success</option>
                  <option value="failure">Failure</option>
                </select>
              </label>
            )}
            <label className="field">
              <span>Damage target</span>
              <select name="targetId" defaultValue="" required>
                <option value="" disabled>Choose a target</option>
                {targets.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
              </select>
            </label>
            <label className="field">
              <span>Damage amount</span>
              <input name="amount" type="number" min={1} max={200} required />
            </label>
            <label className="field">
              <span>Damage type</span>
              <select name="damageType" defaultValue="bludgeoning">
                {DamageTypeSchema.options.map((type) => <option key={type} value={type}>{type}</option>)}
              </select>
            </label>
          </>}
          <button type="submit" className="primary-button">{rolls ? "Approve and roll" : "Apply ruling"}</button>
          <button type="button" className="ghost-button" onClick={() =>
            onResolve({ kind: "dismiss", id: proposal.id, reason: "No ruling applied." })}>Dismiss proposal</button>
        </fieldset>
      </form>
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
