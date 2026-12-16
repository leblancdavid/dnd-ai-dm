import { useState } from "react";
import type { BattlefieldMagic, Character, CombatActionInput, Combatant, CombatState } from "@dnd/shared";
import {
  activeArcaneHand, battlefieldSpellZones, canTargetCombatant, characterSpells, characterWeapon, combatSpellSlotLevels, combatTurn,
  encounterEffectDistance, isCombatTarget, spendBonusAction, spendCombatAction, spendWeaponAttack, SPELLS,
  weaponDistanceLimit,
} from "@dnd/rules-engine";

export default function BattlefieldMagicControl({ actor, character, combat, category, canCast, disabled, onAction }: {
  actor: Combatant;
  character: Character;
  combat: CombatState;
  category: string;
  canCast: boolean;
  disabled: boolean;
  onAction: (action: CombatActionInput) => void;
}) {
  const [chosenSpell, setSpell] = useState<"arcane_hand" | "telekinesis">("arcane_hand");
  const [targetId, setTarget] = useState("");
  const [zoneId, setZone] = useState("");
  const [destinationId, setDestination] = useState("");
  const [slot, setSlot] = useState(0);
  const [command, setCommand] = useState<Extract<BattlefieldMagic, { kind: "arcane-hand" }>["command"]>();
  const turn = combatTurn(combat);
  const hand = activeArcaneHand(actor);
  const layout = combat.layout;
  const send = (use: BattlefieldMagic) => onAction({ kind: "battlefield-magic", turnId: turn.id, use });
  const zonePicker = (name: string, zones: { id: string; name: string }[], selectedId: string, choose: (id: string) => void) =>
    <label className="field"><span>{name}</span><select value={selectedId} onChange={(event) => choose(event.target.value)}>
      <option value="">Choose a zone</option>
      {zones.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
    </select></label>;
  if (category === "Attacks") {
    const weapon = characterWeapon(character, actor);
    if (weapon.alwaysThrown) return null;
    const targets = combat.combatants.filter((owner) => {
      const object = activeArcaneHand(owner);
      return object && (encounterEffectDistance(combat, actor, { zoneId: object.zoneId }) ?? Infinity) <= weaponDistanceLimit(combat, actor, weapon);
    });
    return targets.length > 0 && <fieldset disabled={disabled || !spendWeaponAttack(turn, character).ok} className="combat-action-fields">
      <legend>Arcane hands</legend>
      {targets.map((owner) => <button type="button" className="ghost-button" key={owner.id}
        onClick={() => send({ kind: "attack-hand", sourceId: owner.id })}>Attack {owner.name}’s hand ({activeArcaneHand(owner)?.hp} HP)</button>)}
    </fieldset>;
  }
  if (category === "Defense & movement") {
    const beads = combat.spellAreas?.filter((area) => area.spell === "delayed_blast_fireball" &&
      (encounterEffectDistance(combat, actor, { zoneId: area.originId }) ?? Infinity) <= 5) ?? [];
    const grip = actor.spellConditions?.find(({ spell }) => spell === "arcane_hand");
    return (beads.length > 0 || grip) && <fieldset disabled={disabled || !spendCombatAction(turn).ok} className="combat-action-fields">
      <legend>Battlefield effects in reach</legend>
      {grip && (["athletics", "acrobatics"] as const).map((skill) => <button type="button" key={skill} className="ghost-button"
        onClick={() => send({ kind: "escape-hand", sourceId: grip.sourceId, skill })}>Escape Arcane Hand ({skill})</button>)}
      {beads.length > 0 && zonePicker("Throw destination (optional)", layout?.zones ?? [], destinationId, setDestination)}
      {beads.map((area) => <button type="button" className="ghost-button" key={area.sourceId}
        onClick={() => send({ kind: "touch-bead", sourceId: area.sourceId, destinationId: destinationId || undefined })}>
        Touch bead ({12 + area.slotLevel - 7 + (area.charge ?? 0)}d6)
      </button>)}
    </fieldset>;
  }
  if (category === "Bonus actions" && actor.concentration?.spell === "compulsion") {
    const directions = battlefieldSpellZones(combat, actor, "compulsion");
    return <fieldset disabled={disabled || !spendBonusAction(turn).ok} className="combat-action-fields">
      <legend>Compulsion</legend>
      {zonePicker("Direction toward", directions, zoneId, setZone)}
      <button type="button" className="ghost-button" disabled={!directions.some(({ id }) => id === zoneId)}
        onClick={() => send({ kind: "direct-compulsion", zoneId })}>Direct movement</button>
    </fieldset>;
  }
  const activeTelekinesis = actor.concentration?.spell === "telekinesis";
  const reusing = category === "Bonus actions" ? Boolean(hand) : activeTelekinesis;
  if (category !== "Spells" && !reusing) return null;
  const prepared = characterSpells(character).filter(({ key }) => key === "arcane_hand" || key === "telekinesis");
  if (!reusing && (!canCast || !prepared.length)) return null;
  const key = reusing ? category === "Bonus actions" ? "arcane_hand" : "telekinesis" :
    (prepared.find(({ key }) => key === chosenSpell) ?? prepared[0]).key as "arcane_hand" | "telekinesis";
  const spell = SPELLS[key];
  const positions = key === "arcane_hand" ? battlefieldSpellZones(combat, actor, reusing ? "move-hand" : "cast-hand") : [];
  const position = positions.find(({ id }) => id === zoneId) ?? positions.find(({ id }) => id === hand?.zoneId);
  const from = key === "arcane_hand" ? { ...actor, zoneId: position?.id } : actor;
  const usesTarget = key === "telekinesis" || Boolean(command);
  const range = key === "telekinesis" ? 60 : command === "cover" ? 120 : 5;
  const targets = usesTarget ? combat.combatants.filter((target) => target.id !== actor.id && isCombatTarget(target) &&
    canTargetCombatant(combat, from, target, spell) && (encounterEffectDistance(combat, from, target) ?? 0) <= range) : [];
  const target = targets.find(({ id }) => id === targetId) ?? targets[0];
  const slots = combatSpellSlotLevels(character, spell);
  const castingSlot = slots.includes(slot) ? slot : slots[0];
  const budget = reusing && key === "arcane_hand" ? spendBonusAction(turn) : spendCombatAction(turn, reusing ? undefined : spell);
  return <fieldset className="combat-action-fields" disabled={disabled || !budget.ok}>
    <legend>{reusing ? spell.name : "Battlefield magic"}</legend>
    {!reusing && <label className="field"><span>Spell</span><select value={key} onChange={(event) => {
      setSpell(event.target.value === "telekinesis" ? "telekinesis" : "arcane_hand"); setTarget(""); setZone(""); setCommand(undefined); setDestination("");
    }}>{prepared.map(({ key, name }) => <option key={key} value={key}>{name}</option>)}</select></label>}
    {!reusing && <label className="field"><span>Spell slot</span><select value={castingSlot ?? ""} onChange={(event) => setSlot(Number(event.target.value))}>
      {slots.length ? slots.map((level) => <option key={level} value={level}>Level {level}</option>) : <option value="">No slots left</option>}
    </select></label>}
    {key === "arcane_hand" && <>
      {zonePicker("Hand position", positions, position?.id ?? "", setZone)}
      <label className="field"><span>Command</span><select value={command ?? ""} onChange={(event) => {
        const value = event.target.value;
        if (value === "" || value === "fist" || value === "push" || value === "grasp" || value === "crush" || value === "cover") setCommand(value || undefined);
      }}>
        <option value="">Place or move the hand</option><option value="fist">Clenched fist</option><option value="push">Forceful push</option>
        <option value="grasp">Grasp</option>{hand?.mode === "grip" && <option value="crush">Crush held target</option>}<option value="cover">Interpose</option>
      </select></label>
    </>}
    {usesTarget && <label className="field"><span>Creature</span><select value={target?.id ?? ""} onChange={(event) => { setTarget(event.target.value); setDestination(""); }}>
      {!target && <option value="">No creature in range</option>}
      {targets.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
    </select></label>}
    {(key === "telekinesis" || command === "push") && zonePicker("Move creature to (optional)", layout?.zones ?? [], destinationId, setDestination)}
    <button type="button" className="ghost-button" disabled={(!reusing && !castingSlot) || (usesTarget && !target) || (key === "arcane_hand" && !position)}
      onClick={() => {
        const casting = reusing ? {} : { cast: true as const, slotLevel: castingSlot };
        if (key === "arcane_hand" && position) send({ kind: "arcane-hand", zoneId: position.id, command, targetId: target?.id,
          destinationId: command === "push" ? destinationId || undefined : undefined, ...casting });
        else if (target) send({ kind: "telekinesis", targetId: target.id, destinationId: destinationId || undefined, ...casting });
      }}>{reusing ? "Use" : "Cast"} {spell.name}</button>
  </fieldset>;
}
