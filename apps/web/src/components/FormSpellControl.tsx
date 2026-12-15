import { useState } from "react";
import type { Character, CombatActionInput, Combatant, CombatState, FormSpellInput } from "@dnd/shared";
import { characterSpells, combatSpellSlotLevels, combatTurn, formOptions, formSpells, SPELLS, spendCombatAction, validFormTarget } from "@dnd/rules-engine";

export default function FormSpellControl({ character, party, actor, combat, canCast, disabled, onAction }: {
  character: Character;
  party: Character[];
  actor: Combatant;
  combat: CombatState;
  canCast: boolean;
  disabled: boolean;
  onAction: (input: CombatActionInput) => void;
}) {
  const [choice, setChoice] = useState("");
  const [confirmation, setConfirmation] = useState(false);
  const [slotChoice, setSlot] = useState(0);
  const [picked, setPicked] = useState<Record<string, string>>({});
  const [willing, setWilling] = useState<string[]>([]);
  const [reuseChoice, setReuse] = useState(true);
  const active = actor.concentration?.spell === "shapechange" || actor.concentration?.spell === "animal_shapes" ? actor.concentration.spell : undefined;
  const prepared = canCast ? formSpells.filter((spell) => characterSpells(character).some(({ key }) => key === spell)) : [];
  const reuse = Boolean(active && (reuseChoice || !prepared.length));
  const key = reuse ? active : prepared.find((spell) => spell === choice) ?? prepared[0];
  if (!key) return null;
  const info = SPELLS[key];
  const turn = combatTurn(combat);
  const slots = combatSpellSlotLevels(character, info);
  const slot = slots.includes(slotChoice) ? slotChoice : slots[0];
  const candidates = combat.combatants.flatMap((target) => {
    if (!validFormTarget(combat, actor, target, key, reuse)) return [];
    const level = party.find(({ id }) => id === target.id)?.level ?? (target.id === actor.id ? character.level : undefined);
    const forms = formOptions(key, level, target);
    return forms.length ? [{ target, forms }] : [];
  });
  const targets: FormSpellInput["targets"] = candidates.flatMap(({ target, forms }) => {
    const form = forms.find(({ key }) => key === picked[target.id])?.key;
    if (!form) return [];
    return [{ targetId: target.id, form, willing: willing.includes(target.id) ? true as const : undefined }];
  });
  const confirmed = key === "shapechange" ? confirmation : key !== "animal_shapes" || reuse || targets.every((target) => target.willing);
  return <fieldset className="combat-action-fields" disabled={disabled || !spendCombatAction(turn, reuse ? undefined : info).ok}>
    <legend>Transformation</legend>
    {active && prepared.length > 0 && <label><input type="checkbox" checked={reuse} onChange={(event) => {
      setReuse(event.target.checked); setPicked({}); setConfirmation(false);
    }} /> Change forms with the active spell</label>}
    {!reuse && <>
      <label className="field"><span>Transformation spell</span><select value={key} onChange={(event) => {
        setChoice(event.target.value); setPicked({}); setWilling([]); setConfirmation(false);
      }}>{prepared.map((spell) => <option key={spell} value={spell}>{SPELLS[spell].name}</option>)}</select></label>
      <label className="field"><span>Spell slot</span><select value={slot ?? ""} onChange={(event) => setSlot(Number(event.target.value))}>
        {slots.length ? slots.map((level) => <option key={level} value={level}>Level {level}</option>) : <option value="">No slot available</option>}
      </select></label>
    </>}
    {candidates.map(({ target, forms }) => <div key={target.id}>
      <label className="field"><span>{target.name}’s new form</span><select value={picked[target.id] ?? ""} onChange={(event) => {
        setConfirmation(false);
        setPicked(key === "animal_shapes" ? { ...picked, [target.id]: event.target.value } : { [target.id]: event.target.value });
      }}><option value="">Leave unchanged</option>{forms.map((form) =>
        <option key={form.key} value={form.key}>{form.name} ({form.hp} HP)</option>)}</select></label>
      {picked[target.id] && key !== "shapechange" && !reuse && target.id !== actor.id && <label>
        <input type="checkbox" checked={willing.includes(target.id)} onChange={(event) =>
          setWilling(event.target.checked ? [...willing, target.id] : willing.filter((id) => id !== target.id))} /> The target is willing.
      </label>}
    </div>)}
    {key === "shapechange" && <label><input type="checkbox" checked={confirmation} onChange={(event) => setConfirmation(event.target.checked)} />
      The DM confirms the caster has seen this creature and has the 1,500 gp jade circlet.
    </label>}
    <button type="button" className="ghost-button" disabled={(!reuse && !slot) || !targets.length || !confirmed}
      onClick={() => onAction({ kind: "form-spell", turnId: turn.id, use: { spell: key, targets,
        reuse: reuse ? true : undefined, slotLevel: reuse ? undefined : slot, sceneConfirmed: confirmation ? true : undefined } })}>
      {reuse ? "Change forms" : `Cast ${info.name}`}
    </button>
  </fieldset>;
}
