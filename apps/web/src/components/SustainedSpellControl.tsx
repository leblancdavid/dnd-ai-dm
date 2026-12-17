import { useState } from "react";
import { EyebiteModeSchema, SustainedSpellKeySchema, type Character, type CombatActionInput, type Combatant,
  type CombatState, type SustainedSpellInput, type SustainedSpellKey } from "@dnd/shared";
import { activeSustainedSpell, canUseMetamagic, characterSpells, combatSpellSlotLevels, combatTurn, hasTimedCombatEffect, SPELLS,
  sustainedBudget, sustainedSpellNeedsTarget, sustainedSpellNeedsZone, sustainedTargets, sustainedZones } from "@dnd/rules-engine";
import { SpellHelp } from "./RuleHelp";

export default function SustainedSpellControl({ character, actor, combat, disabled, canCast, onAction }: {
  character: Character; actor: Combatant; combat: CombatState; disabled: boolean; canCast: boolean;
  onAction: (input: CombatActionInput) => void;
}) {
  const active = activeSustainedSpell(combat, actor);
  const blink = hasTimedCombatEffect(actor, "blink");
  const known = characterSpells(character).flatMap(({ key }) => {
    const parsed = SustainedSpellKeySchema.safeParse(key);
    return parsed.success ? [parsed.data] : [];
  });
  const preferred = SustainedSpellKeySchema.safeParse(active?.spell ?? (blink ? "blink" : known[0]));
  const [choice, setChoice] = useState<SustainedSpellKey | undefined>();
  const [recast, setRecast] = useState(false);
  const [selectedZone, setSelectedZone] = useState("");
  const [selectedTarget, setSelectedTarget] = useState("");
  const [slot, setSlot] = useState<number>();
  const [eyebite, setEyebite] = useState<NonNullable<SustainedSpellInput["eyebite"]>>("asleep");
  const [metal, setMetal] = useState("");
  const [worn, setWorn] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const [stormy, setStormy] = useState(false);
  const [extend, setExtend] = useState(false);
  const key = choice ?? (preferred.success ? preferred.data : undefined);
  if (!key) return null;
  const spell = SPELLS[key];
  const continuing = !recast && (active?.spell === key || (key === "blink" && blink));
  const step = continuing ? key === "blink" ? "dismiss" : key === "flame_blade" && active?.sustained?.bladeReleased ? "evoke-blade" : "use" : "cast";
  const zones = sustainedZones(combat, actor, key, step);
  const zone = zones.find(({ id }) => id === selectedZone) ?? zones[0];
  const targets = sustainedTargets(combat, actor, key, step, zone?.id);
  const requiresTarget = sustainedSpellNeedsTarget(key, step);
  const target = targets.find(({ id }) => id === selectedTarget) ?? (requiresTarget ? targets[0] : undefined);
  const slots = combatSpellSlotLevels(character, spell);
  const slotLevel = slots.includes(slot ?? 0) ? slot : slots[0];
  const canExtend = !continuing && key === "gust_of_wind" && Boolean(canUseMetamagic(character, spell, "extended"));
  const validated = (!sustainedSpellNeedsZone(key) || Boolean(zone)) && (!requiresTarget || Boolean(target)) &&
    (continuing || (canCast && slotLevel !== undefined && (key !== "heat_metal" || Boolean(metal.trim())) &&
      (!["call_lightning", "arcane_sword"].includes(key) || confirmed))) &&
    !(step === "use" && key === "heat_metal" && active?.sustained?.initialTurnId === combat.turn?.id);
  const turnId = combatTurn(combat).id;
  const submit = () => onAction({
    kind: "sustained-spell", turnId, spell: key, step, zoneId: zone?.id, targetId: target?.id,
    ...(!continuing && { slotLevel }),
    ...(canExtend && extend && { metamagic: "extended" as const }),
    ...(key === "eyebite" && { eyebite }),
    ...(!continuing && key === "heat_metal" && { metal: { name: metal.trim(), worn } }),
    ...(!continuing && key === "call_lightning" && { skyConfirmed: true as const, stormy: stormy ? true : undefined }),
    ...(!continuing && key === "arcane_sword" && { componentConfirmed: true as const }),
  });
  return <fieldset className="combat-action-fields" disabled={disabled}>
    <legend>Sustained spells</legend>
    <label className="field"><span>Spell</span><select value={key} onChange={(event) => {
      setChoice(SustainedSpellKeySchema.parse(event.target.value));
      setRecast(false); setSelectedZone(""); setSelectedTarget(""); setConfirmed(false); setSlot(undefined); setExtend(false);
    }}>
      {[...new Set([...known, key])].map((id) => <option key={id} value={id}>{SPELLS[id].name}</option>)}
    </select></label>
    <SpellHelp spell={spell} />
    {(active?.spell === key || (key === "blink" && blink)) && known.includes(key) && canCast &&
      <label><input type="checkbox" checked={recast} onChange={(event) => setRecast(event.target.checked)} /> Cast again instead</label>}
    {!continuing && slots.length > 0 && <label className="field"><span>Spell slot</span>
      <select value={slotLevel} onChange={(event) => setSlot(Number(event.target.value))}>
        {slots.map((level) => <option key={level} value={level}>Level {level}</option>)}
      </select>
    </label>}
    {canExtend && <label><input type="checkbox" checked={extend} onChange={(event) => setExtend(event.target.checked)} />
      Extended Spell (1 sorcery point)
    </label>}
    {sustainedSpellNeedsZone(key) && <label className="field"><span>Destination or aim zone</span>
      <select value={zone?.id ?? ""} onChange={(event) => { setSelectedZone(event.target.value); setSelectedTarget(""); }}>
        {!zones.length && <option value="">No eligible zones</option>}
        {zones.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
      </select>
    </label>}
    {(requiresTarget || targets.length > 0) && <label className="field"><span>Target creature</span>
      <select value={target?.id ?? ""} onChange={(event) => setSelectedTarget(event.target.value)}>
        {!requiresTarget && <option value="">No target</option>}
        {requiresTarget && !targets.length && <option value="">No eligible targets</option>}
        {targets.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
      </select>
    </label>}
    {key === "eyebite" && <label className="field"><span>Eyebite effect</span>
      <select value={eyebite} onChange={(event) => setEyebite(EyebiteModeSchema.parse(event.target.value))}>
        {EyebiteModeSchema.options.map((mode) => <option key={mode}>{mode}</option>)}
      </select></label>}
    {!continuing && key === "heat_metal" && <>
      <label className="field"><span>Visible manufactured metal object</span><input maxLength={100} value={metal}
        onChange={(event) => setMetal(event.target.value)} /></label>
      <label><input type="checkbox" checked={worn} onChange={(event) => setWorn(event.target.checked)} /> The target is wearing the object</label>
    </>}
    {!continuing && (key === "arcane_sword" || key === "call_lightning") && <label>
      <input type="checkbox" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} />{
        key === "arcane_sword" ? " Confirm the 250 gp platinum sword." : " Confirm space for a storm cloud overhead."}
    </label>}
    {!continuing && key === "call_lightning" && <label><input type="checkbox" checked={stormy} onChange={(event) => setStormy(event.target.checked)} /> Use an existing outdoor storm</label>}
    <button type="button" className="ghost-button" disabled={!validated || !sustainedBudget(combat, { spell: key, step }).ok}
      onClick={submit}>{step === "cast" ? `Cast ${spell.name}` : step === "dismiss" ? "Dismiss Blink" : step === "evoke-blade" ? "Evoke the blade" : `Use ${spell.name}`}</button>
    {continuing && key === "flame_blade" && step === "use" && <button type="button" className="ghost-button"
      onClick={() => onAction({ kind: "sustained-spell", turnId, spell: key, step: "release-blade" })}>Release blade</button>}
  </fieldset>;
}
