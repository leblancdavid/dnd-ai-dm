import { useState } from "react";
import type { Character, CombatActionInput, Combatant, CombatState } from "@dnd/shared";
import {
  activeSpiritualWeapon, combatSpellSlotLevels, combatTurn, dispelAreaTargets, encounterEffectDistance, isCombatTarget, isHiddenFrom,
  lifeAtZero, SPELLS, spendBonusAction, spendCombatAction, SPIRITUAL_WEAPON_MOVEMENT, SPIRITUAL_WEAPON_RANGE, zoneDistance,
} from "@dnd/rules-engine";

interface Props {
  character: Character;
  combat: CombatState;
  actor: Combatant;
  disabled: boolean;
  onAction: (input: CombatActionInput) => void;
}

export function SpiritualWeaponControl({ character, combat, actor, disabled, onAction, canCast }: Props & { canCast: boolean }) {
  const weapon = activeSpiritualWeapon(combat, actor);
  const [recast, setRecast] = useState(false);
  const [selectedZone, setSelectedZone] = useState("");
  const [selectedTarget, setSelectedTarget] = useState("");
  const [selectedSlot, setSelectedSlot] = useState<number>();
  const turn = combatTurn(combat);
  const moving = Boolean(weapon && !recast);
  const from = moving ? weapon?.zoneId : actor.zoneId;
  const layout = combat.layout;
  const zones = layout && from ? layout.zones.filter(({ id }) =>
    zoneDistance(layout, from, id, true) <= (moving ? SPIRITUAL_WEAPON_MOVEMENT : SPIRITUAL_WEAPON_RANGE)) : [];
  const zoneId = zones.some(({ id }) => id === selectedZone) ? selectedZone : from;
  const targets = combat.combatants.filter((target) => target.id !== actor.id && isCombatTarget(target) &&
    !isHiddenFrom(target, actor) && (!layout || (encounterEffectDistance(combat, { ...actor, zoneId }, target) ?? Infinity) <= 5));
  const targetId = targets.some(({ id }) => id === selectedTarget) ? selectedTarget : undefined;
  const slots = combatSpellSlotLevels(character, SPELLS.spiritual_weapon);
  const slotLevel = slots.find((level) => level === selectedSlot) ?? slots[0];
  const available = moving ? spendBonusAction(turn).ok : canCast && slotLevel !== undefined && spendCombatAction(turn, SPELLS.spiritual_weapon).ok;
  return (
    <fieldset className="combat-action-fields" disabled={disabled}>
      <legend>Spiritual Weapon</legend>
      {weapon && canCast && <label><input type="checkbox" checked={recast} onChange={(event) => setRecast(event.target.checked)} /> Cast a new weapon</label>}
      {!moving && slots.length > 0 && <label className="field">
        <span>Spell slot</span>
        <select value={slotLevel} onChange={(event) => setSelectedSlot(Number(event.target.value))}>
          {slots.map((level) => <option key={level} value={level}>Level {level}</option>)}
        </select>
      </label>}
      {zones.length > 0 && <label className="field">
        <span>Weapon destination</span>
        <select value={zoneId} onChange={(event) => setSelectedZone(event.target.value)}>
          {zones.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
        </select>
      </label>}
      <label className="field">
        <span>Weapon target</span>
        <select value={targetId ?? ""} onChange={(event) => setSelectedTarget(event.target.value)}>
          <option value="">No attack</option>
          {targets.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
        </select>
      </label>
      <button type="button" className="ghost-button" disabled={!available}
        onClick={() => onAction({ kind: "spiritual-weapon", turnId: turn.id, moving, zoneId, targetId,
          slotLevel: moving ? undefined : slotLevel })}>
        {moving ? "Direct weapon" : "Cast Spiritual Weapon"}
      </button>
    </fieldset>
  );
}

export function RevivifyControl({ character, combat, actor, disabled, onAction }: Props) {
  const [selectedTarget, setSelectedTarget] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const targets = combat.combatants.filter((target) => target.kind === "pc" && !target.withdrawn &&
    lifeAtZero(target)?.status === "dead" && (encounterEffectDistance(combat, actor, target) ?? 0) <= 5);
  const targetId = targets.find(({ id }) => id === selectedTarget)?.id ?? targets[0]?.id;
  const slotLevel = combatSpellSlotLevels(character, SPELLS.revivify)[0];
  const turn = combatTurn(combat);
  if (!targets.length) return null;
  return (
    <fieldset className="combat-action-fields" disabled={disabled}>
      <legend>Revivify</legend>
      <label className="field">
        <span>Dead ally</span>
        <select value={targetId} onChange={(event) => { setSelectedTarget(event.target.value); setConfirmed(false); }}>
          {targets.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
        </select>
      </label>
      <label><input type="checkbox" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} /> The DM confirms eligible remains, death within one minute, and diamonds worth 300 gp.</label>
      <button type="button" className="ghost-button"
        disabled={!confirmed || !slotLevel || !spendCombatAction(turn, SPELLS.revivify).ok}
        onClick={() => targetId && onAction({ kind: "revivify", turnId: turn.id, targetId, slotLevel,
          revival: { confirmed: true, minutesSinceDeath: 1 } })}>
        Cast Revivify
      </button>
    </fieldset>
  );
}

export function DispelAreaControl({ character, combat, actor, disabled, onAction, disintegrate }: Props & { disintegrate?: true }) {
  const [selection, setSelection] = useState("");
  const [selectedSlot, setSelectedSlot] = useState<number>();
  const spell = disintegrate ? SPELLS.disintegrate : SPELLS.dispel_magic;
  const areas = dispelAreaTargets(combat, actor.id, disintegrate);
  const keyFor = (area: (typeof areas)[number]) => JSON.stringify([area.spell, area.sourceId, area.originId]);
  const selected = areas.find((area) => keyFor(area) === selection) ?? areas[0];
  const slots = combatSpellSlotLevels(character, spell);
  const slotLevel = slots.find((level) => level === selectedSlot) ?? slots[0];
  const turn = combatTurn(combat);
  if (!selected) return null;
  return (
    <fieldset className="combat-action-fields" disabled={disabled}>
      <legend>{spell.name} · area effects</legend>
      <label className="field">
        <span>Area spell</span>
        <select value={keyFor(selected)} onChange={(event) => setSelection(event.target.value)}>
          {areas.map((area) => <option key={keyFor(area)} value={keyFor(area)}>
            {SPELLS[area.spell].name} · {combat.layout?.zones.find(({ id }) => id === area.originId)?.name ?? area.originId}
          </option>)}
        </select>
      </label>
      <label className="field">
        <span>{spell.name} slot</span>
        <select value={slotLevel ?? ""} onChange={(event) => setSelectedSlot(Number(event.target.value))}>
          {!slots.length && <option value="">No slots left</option>}
          {slots.map((level) => <option key={level} value={level}>Level {level}</option>)}
        </select>
      </label>
      <button type="button" className="ghost-button" disabled={!slotLevel || !spendCombatAction(turn, spell).ok}
        onClick={() => onAction({ kind: "dispel-area", turnId: turn.id, areaSpell: selected.spell, zoneId: selected.originId,
          sourceId: selected.sourceId, slotLevel, disintegrate })}>
        {disintegrate ? "Destroy wall" : "Dispel area"}
      </button>
    </fieldset>
  );
}
