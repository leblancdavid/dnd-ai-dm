import { useState } from "react";
import { AnimatedObjectSchema, InsectProfileSchema, SummonCastSchema, type Character, type CombatActionInput,
  type CombatState, type SummoningSpell } from "@dnd/shared";
import {
  characterSpells, combatSpellSlotLevels, combatTurn, currentCombatant, isSummoningSpell,
  partySide, SPELLS, summonCount, summonProfileOptions,
} from "@dnd/rules-engine";

export default function SummonCombatPanel({ character, combat, disabled, onAction }: {
  character: Character;
  combat: CombatState;
  disabled: boolean;
  onAction: (action: CombatActionInput) => void;
}) {
  const [spellChoice, setSpell] = useState("");
  const [selectedSlot, setSlot] = useState(0);
  const [tier, setTier] = useState<1 | 2 | 4 | 8>(1);
  const [profileChoice, setProfile] = useState("");
  const [count, setCount] = useState(1);
  const [size, setSize] = useState("Tiny");
  const [mobility, setMobility] = useState("walk");
  const [position, setPosition] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [orderSpell, setOrderSpell] = useState<SummoningSpell>();
  const [memberId, setMember] = useState("");
  const [directive, setDirective] = useState("defend");
  const [targetChoice, setTarget] = useState("");
  const turn = combatTurn(combat);
  const caster = currentCombatant(combat);
  const known = characterSpells(character).filter(({ key, castingTime }) => isSummoningSpell(key) && castingTime === "action");
  const owned = combat.combatants.filter(({ hp, withdrawn, summoned }) =>
    hp > 0 && !withdrawn && summoned?.casterId === character.id && !summoned.hostile);
  if (!known.length && !owned.length) return null;
  const spell = known.find(({ key }) => key === spellChoice);
  const slots = spell ? combatSpellSlotLevels(character, spell) : [];
  const slot = slots.includes(selectedSlot) ? selectedSlot : slots[0];
  const profiles = spell && isSummoningSpell(spell.key) && slot ? summonProfileOptions(spell.key, slot, tier) : [];
  const profile = profiles.find(({ key }) => key === profileChoice) ?? profiles[0];
  const zones = combat.layout?.zones ?? [];
  const zoneId = zones.find(({ id }) => id === position)?.id ?? caster?.zoneId;
  const groups = [...new Set(owned.flatMap(({ summoned }) => summoned ? [summoned.spell] : []))];
  const selectedGroup = groups.includes(orderSpell!) ? orderSpell : groups[0];
  const members = owned.filter(({ summoned }) => summoned?.spell === selectedGroup);
  const selectedMember = members.find(({ id }) => id === memberId);
  const enemies = combat.combatants.filter((actor) => !partySide(actor) && actor.hp > 0 && !actor.withdrawn);
  const targetId = enemies.find(({ id }) => id === targetChoice)?.id ?? enemies[0]?.id;
  const selectedZone = zones.find(({ id }) => id === targetChoice)?.id ?? zones[0]?.id;
  const ordersDisabled = disabled || Boolean(turn.pendingAttack);
  const castDisabled = ordersDisabled || !confirmed || !slot || Boolean(turn.action && (!turn.actionSurged || turn.surgeAction));
  const cast = () => {
    if (!spell || !slot) return;
    const key = spell.key;
    const summoning = key === "animate_objects" ? { spell: key, objects: [{ size, mobility, count }] }
      : key === "giant_insect" ? { spell: key, profile: profile?.key, count }
        : key === "conjure_animals" || key === "conjure_woodland_beings"
          ? { spell: key, tier, roster: [{ profile: profile?.key, count: summonCount(key, tier, slot) }] } : undefined;
    const parsed = SummonCastSchema.safeParse(summoning);
    if (parsed.success) onAction({ kind: "cast-summon", turnId: turn.id, summoning: parsed.data, zoneId, sceneConfirmed: true, slotLevel: slot });
  };
  return <details className="combat-action-detail">
    <summary>Summoning and orders</summary>
    {known.length > 0 && <>
      <label className="field"><span>Summoning spell</span><select value={spellChoice} disabled={disabled} onChange={(event) => {
        setSpell(event.target.value); setSlot(0); setTier(1); setProfile(""); setCount(1); setConfirmed(false);
      }}>
        <option value="">Choose a spell</option>
        {known.map(({ key, name }) => <option key={key} value={key}>{name}</option>)}
      </select></label>
      {spell && <>
        <label className="field"><span>Summoning slot</span><select value={slot ?? ""} disabled={disabled} onChange={(event) => setSlot(Number(event.target.value))}>
          {slots.length ? slots.map((level) => <option key={level} value={level}>Level {level}</option>) : <option value="">No slot available</option>}
        </select></label>
        {(spell.key === "conjure_animals" || spell.key === "conjure_woodland_beings") &&
          <label className="field"><span>Group tier</span><select value={tier} disabled={disabled} onChange={(event) => {
            setTier(Number(event.target.value) as 1 | 2 | 4 | 8); setProfile("");
          }}>
            <option value={1}>1 of up to CR 2</option><option value={2}>2 of up to CR 1</option>
            <option value={4}>4 of up to CR ½</option><option value={8}>8 of up to CR ¼</option>
          </select></label>}
        {spell.key !== "animate_objects" && <label className="field"><span>Creature profile</span>
          <select value={profile?.key ?? ""} disabled={disabled} onChange={(event) => { setProfile(event.target.value); setCount(1); }}>
            {profiles.map(({ key, name }) => <option key={key} value={key}>{name}</option>)}
            {!profiles.length && <option value="">No qualifying profile</option>}
          </select>
        </label>}
        {spell.key === "animate_objects" && <>
          <label className="field"><span>Object size</span><select value={size} disabled={disabled} onChange={(event) => setSize(event.target.value)}>
            {AnimatedObjectSchema.shape.size.options.map((option) => <option key={option}>{option}</option>)}
          </select></label>
          <label className="field"><span>Object movement</span><select value={mobility} disabled={disabled} onChange={(event) => setMobility(event.target.value)}>
            {AnimatedObjectSchema.shape.mobility.options.map((option) => <option key={option}>{option}</option>)}
          </select></label>
        </>}
        {(spell.key === "animate_objects" || spell.key === "giant_insect") && <label className="field"><span>Number of targets</span>
          <input type="number" min={1} max={spell.key === "animate_objects" ? 18 : 10} value={count} disabled={disabled}
            onChange={(event) => setCount(Number(event.target.value))} />
        </label>}
        {zones.length > 0 && <label className="field"><span>Summoning zone</span><select value={zoneId ?? ""} disabled={disabled}
          onChange={(event) => setPosition(event.target.value)}>
          {zones.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
        </select></label>}
        <label><input type="checkbox" checked={confirmed} disabled={disabled} onChange={(event) => setConfirmed(event.target.checked)} />
          Confirm the scene targets, components, and space with the DM.
        </label>
        <button type="button" className="ghost-button" disabled={castDisabled ||
          (spell.key !== "animate_objects" && !profile) || (spell.key === "giant_insect" && !InsectProfileSchema.safeParse(profile?.key).success)}
          onClick={cast}>Cast {spell.name}</button>
      </>}
    </>}
    {members.length > 0 && <>
      <label className="field"><span>Creatures to command</span><select value={selectedGroup} disabled={disabled}
        onChange={(event) => { setOrderSpell(groups.find((key) => key === event.target.value)); setMember(""); }}>
        {groups.map((key) => <option key={key} value={key}>{SPELLS[key].name}</option>)}
      </select></label>
      <label className="field"><span>Apply order to</span><select value={selectedMember?.id ?? ""} disabled={disabled} onChange={(event) => setMember(event.target.value)}>
        <option value="">All selected spell's creatures</option>
        {members.map(({ id, name, hp, maxHp }) => <option key={id} value={id}>{name} ({hp}/{maxHp} HP)</option>)}
      </select></label>
      <label className="field"><span>Order</span><select value={directive} disabled={disabled} onChange={(event) => setDirective(event.target.value)}>
        <option value="defend">Defend</option><option value="attack">Attack</option>{zones.length > 0 && <option value="move">Move</option>}
      </select></label>
      {directive === "attack" && <label className="field"><span>Attack target</span><select value={targetId ?? ""} disabled={disabled}
        onChange={(event) => setTarget(event.target.value)}>{enemies.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}</select></label>}
      {directive === "move" && <label className="field"><span>Destination</span><select value={selectedZone ?? ""} disabled={disabled}
        onChange={(event) => setTarget(event.target.value)}>{zones.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}</select></label>}
      <button type="button" className="ghost-button" disabled={ordersDisabled || (directive === "attack" && !targetId)} onClick={() => {
        if (directive === "attack" && !targetId || directive === "move" && !selectedZone) return;
        onAction({ kind: "order-summons", turnId: turn.id, memberIds: selectedMember ? [selectedMember.id] : members.map(({ id }) => id),
          order: directive === "attack" ? { kind: "attack", targetId: targetId! } :
            directive === "move" ? { kind: "move", zoneId: selectedZone! } : { kind: "defend" } });
      }}>Issue order</button>
      {selectedGroup === "giant_insect" && selectedMember && <button type="button" className="ghost-button" disabled={ordersDisabled}
        onClick={() => onAction({ kind: "dismiss-insect", turnId: turn.id, memberId: selectedMember.id })}>Return insect to normal size (action)</button>}
    </>}
  </details>;
}
