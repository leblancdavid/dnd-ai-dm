import { useState } from "react";
import { classAbilityHelp } from "../class-ability-help";
import RuleHelp, { SpellHelp } from "./RuleHelp";
import { ABILITY_LABELS, ENCOUNTER_TASK_LABELS, MAX_READIED_PATHS, ReactionMetamagicSchema, type ReactionMetamagic,
  type CampaignDifficulty, type Character, type Combatant, type CombatReactionInput, type CombatState,
  type NaturalAttack, type PendingCombatReaction, type RestorableCondition } from "@dnd/shared";
import { SHIELD_AC_BONUS, SPELLS, characterWeapon, counterspellResponseSlots, formatModifier,
   canReleaseReadiedSpell, combatConditions, combatTargetBlocker, encounterEffectDistance, hasImprovedDivineSmite, heroDifficultyClass,
   weaponDistanceLimit, saveReroll, missileTargets, abilityModifier, throwableWeapon, spellAreaOrigins, spellUsesZones,
   sculptSpellLimit, sculptSpellTargets, mountedSteed,
  readiedMovementPaths, remainingSlots, spellForCaster, spellRangeFeet, spellTargetCount, validateSpellGroupTargets,
    inspirationDie, pendingEndSave, pendingGreaseSave, savingThrowModifier, featherFallTargets, METAMAGIC, spellReactionSlots,
    empoweredDiceLimit, readyMetamagicSpell, unprotectedMissileTargetIds, hasRepellingBlast, spellAreaDamageExpressions, wildShapeStats } from "@dnd/rules-engine";
import DivineSmiteControls from "./DivineSmiteControls";
import StunningStrikeControl from "./StunningStrikeControl";

interface Props {
  reaction: PendingCombatReaction;
  target: Character;
  combatant?: Combatant;
  combat?: CombatState;
  auraBonus?: number;
  resistanceAvailable?: boolean;
  attackerName: string;
  difficulty: CampaignDifficulty;
  isOwner: boolean;
  disabled: boolean;
  onRespond: (input: CombatReactionInput) => void;
}

export default function AttackReactionPanel({
  reaction, target, combatant, combat, auraBonus = 0, resistanceAvailable, attackerName, difficulty, isOwner, disabled, onRespond,
}: Props) {
  const [chosenSlot, setChosenSlot] = useState(0);
  const [naturalAttack, setNaturalAttack] = useState<NaturalAttack>();
  const [sculptedTargets, setSculptedTargets] = useState<string[]>([]);
  const [readyCondition, setReadyCondition] = useState<"blinded" | "deafened">("blinded");
  const [restoreCondition, setRestoreCondition] = useState<RestorableCondition>();
  const mounted = Boolean(combat && combatant && mountedSteed(combat, combatant));
  const [protectedChoice, setProtected] = useState<string[]>();
   const [readyTargetId, setReadyTargetId] = useState("");
   const [throwReadyWeapon, setThrowReadyWeapon] = useState(false);
   const [groupTargets, setGroupTargets] = useState<string[]>([]);
   const [repellingBeams, setRepellingBeams] = useState<boolean[]>([]);
  const [route, setRoute] = useState<string[]>([]);
   const [empoweredDice, setEmpoweredDice] = useState<number[]>([]);
   const [chosenMetamagic, setChosenMetamagic] = useState<ReactionMetamagic>();
   const reactionSpell = reaction.kind === "shield" || reaction.kind === "magic-missile-shield" ? "shield"
     : reaction.kind === "feather-fall" ? "feather_fall" : reaction.kind === "hellish-rebuke" ? "hellish_rebuke" : undefined;
   const castOptions = isOwner && combat && combatant && reactionSpell
     ? [undefined, ...ReactionMetamagicSchema.options].flatMap(metamagic => {
       const slots = spellReactionSlots(combat, combatant, target, reactionSpell, metamagic);
       const falling = reaction.kind === "feather-fall" ? featherFallTargets(combat, combatant, reaction.falling, metamagic) : undefined;
       return slots.length && (!falling || falling.length) ? [{ metamagic, slots, falling }] : [];
     }) : [];
   const castChoice = castOptions.find(choice => choice.metamagic === chosenMetamagic) ?? castOptions[0];
   const metamagic = castChoice?.metamagic;
   const metamagicControl = (castOptions.length > 1 || metamagic) && <label className="field">
     <span>Casting option</span>
     <select value={metamagic ?? ""} disabled={disabled} onChange={event => {
       setChosenMetamagic(ReactionMetamagicSchema.safeParse(event.target.value).data);
       setProtected(undefined);
     }}>
       {castOptions.map(({ metamagic: option }) => <option key={option ?? "none"} value={option ?? ""}>
         {option ? `${METAMAGIC[option].name} · 1 sorcery point` : "No Metamagic"}
       </option>)}
     </select>
   </label>;
  const automaticSource = "automatic" in reaction && reaction.automatic && combat
    ? (reaction.triggerSourceId ? combat.combatants.find(({ id }) => id === reaction.triggerSourceId)
      : combat.combatants[combat.turnIndex])?.name : undefined;
  const automatic = "automatic" in reaction && reaction.automatic;
  const automaticSummary = automaticSource && automatic &&
    `${automaticSource} ${automatic === true ? "is starting its turn." : {
      "enemy-entered-range": "moved into range.",
      "enemy-finished-spell": "finished casting a spell.",
      "enemy-finished-attack": "finished a weapon attack.",
     }[automatic]}`;
  if (reaction.kind === "empowered-spell") {
     const used = reaction.rays?.empoweredDiceUsed ?? 0;
     const limit = empoweredDiceLimit(target) - used;
     const rayTarget = reaction.rays && combat?.combatants.find(actor => actor.id === reaction.recipientId);
    const missiles = reaction.missiles;
    const recipients = missiles && unprotectedMissileTargetIds(missiles.targetIds, missiles.protection)
      .map(id => combat?.combatants.find(actor => actor.id === id));
    return <div className="attack-reaction">
       <p>{SPELLS[reaction.spell].name}{rayTarget ? ` against ${rayTarget.name}` : ""}: choose up to {limit} damage {limit === 1 ? "die" : "dice"} to reroll{used ? " from your remaining allowance" : " for 1 sorcery point"}. You must keep the new rolls.</p>
      {reaction.dice.map((face, index) => {
        const recipient = recipients?.[index];
        if (recipients && !recipient) return null;
        return <label key={index}>
          <input type="checkbox" checked={empoweredDice.includes(index)}
            disabled={disabled || !isOwner || Boolean(recipient?.shielded) || (!empoweredDice.includes(index) && empoweredDice.length >= limit)}
            onChange={event => setEmpoweredDice(event.target.checked ? [...empoweredDice, index] : empoweredDice.filter(die => die !== index))} />
          {recipient ? `Dart ${index + 1} · ${recipient.name}` : `Die ${index + 1}`}: {face}{recipient?.shielded ? " (blocked by Shield)" : ""}
        </label>;
      })}
      <button disabled={disabled || !isOwner || !empoweredDice.length}
        onClick={() => onRespond({ id: reaction.id, response: "empower-spell", dice: empoweredDice })}>Reroll selected dice</button>
      <button disabled={disabled} onClick={() => onRespond({ id: reaction.id, response: "pass" })}>Keep damage</button>
    </div>;
  }
  if (reaction.kind === "cutting-words-area") {
    const { spell, slotLevel, dice } = reaction.areaCast;
    const parts = spellAreaDamageExpressions(SPELLS[spell], 1, slotLevel);
    return <section className="combat-action-fields" aria-label="Cutting Words">
      <p>{attackerName} rolls shared damage for {SPELLS[spell].name}. Choose one damage roll to reduce.</p>
      {isOwner && parts.map(({ type }, index) => <button key={index} type="button" className="primary-button" disabled={disabled}
        onClick={() => onRespond({ id: reaction.id, response: "cutting-words", damagePart: index })}>
        Reduce {dice[index]?.reduce((total, face) => total + face, 0)} {type} damage (1d{inspirationDie(target.level)})
      </button>)}
      <button type="button" className="ghost-button" disabled={disabled}
        onClick={() => onRespond({ id: reaction.id, response: "pass" })}>{isOwner ? "Pass" : `Pass for ${target.name}`}</button>
    </section>;
  }
  if (reaction.kind === "cutting-words") {
    const victim = combat?.combatants.find(actor => actor.id === reaction.victimId);
    const sides = inspirationDie(target.level);
    const attack = reaction.departure ? "opportunity attack" : reaction.legendaryAttack ? "legendary attack" : "attack";
    return <section className="combat-action-fields" aria-label="Cutting Words">
       <p>{reaction.damageRoll ? `${attackerName} rolls ${reaction.damageRoll.total} damage against ${victim?.name ?? "an ally"} (${attack}).` :
         reaction.netEscape ? `${attackerName} rolls ${reaction.attack.total} on a Strength check to escape a net.` :
         reaction.grappleEscape ? `${attackerName} rolls ${reaction.attack.total} to escape ${victim?.name ?? "an ally"}’s grapple.` :
          reaction.stealthCheck === "search" ? `${attackerName} rolls ${reaction.attack.total} on a Perception check to Search.` :
          reaction.stealthCheck === "hide" ? `${attackerName} rolls ${reaction.attack.total} on a Stealth check to Hide.` :
            `${attackerName} rolls ${reaction.attack.total} to hit ${victim?.name ?? "an ally"} (${attack}).`}</p>
      {isOwner && <button type="button" className="primary-button" disabled={disabled}
        onClick={() => onRespond({ id: reaction.id, response: "cutting-words" })}>
        {reaction.extraDamageRoll || reaction.poisonDamageRoll ? "Reduce primary damage" : "Use Cutting Words"} (1d{sides})
      </button>}
      {isOwner && reaction.extraDamageRoll && <button type="button" className="ghost-button" disabled={disabled}
        onClick={() => onRespond({ id: reaction.id, response: "cutting-words", damagePart: 1 })}>
        Reduce {reaction.extraDamageRoll.total} extra {reaction.extraDamageRoll.type} damage (1d{sides})
      </button>}
      {isOwner && reaction.poisonDamageRoll && <button type="button" className="ghost-button" disabled={disabled}
        onClick={() => onRespond({ id: reaction.id, response: "cutting-words", damagePart: 2 })}>
        Reduce {reaction.poisonDamageRoll.total} poison damage before the save (1d{sides})
      </button>}
      <button type="button" className="ghost-button" disabled={disabled}
        onClick={() => onRespond({ id: reaction.id, response: "pass" })}>{isOwner ? "Pass" : `Pass for ${target.name}`}</button>
    </section>;
  }
  if (reaction.kind === "gaze-consent") {
    return <section className="combat-action-fields" aria-label="Gaze of Two Minds">
      <p>{attackerName} asks to use {target.name}’s senses. Accepting spends the Warlock’s action and does not spend your reaction.</p>
      {isOwner && <button type="button" className="primary-button" disabled={disabled}
        onClick={() => onRespond({ id: reaction.id, response: "accept-gaze" })}>Accept link</button>}
      <button type="button" className="ghost-button" disabled={disabled}
        onClick={() => onRespond({ id: reaction.id, response: "pass" })}>{isOwner ? "Decline" : `Decline for ${target.name}`}</button>
    </section>;
  }
  if (reaction.kind === "protection") {
    const victim = combat?.combatants.find(actor => actor.id === reaction.victimId);
    return <section className="combat-action-fields" aria-label="Protection">
      <p>{attackerName} is about to attack {victim?.name ?? "an ally"}. Use your reaction to impose disadvantage?</p>
      {isOwner && <button type="button" className="primary-button" disabled={disabled}
        onClick={() => onRespond({ id: reaction.id, response: "protection" })}>Use Protection</button>}
      <button type="button" className="ghost-button" disabled={disabled}
        onClick={() => onRespond({ id: reaction.id, response: "pass" })}>{isOwner ? "Pass" : `Pass for ${target.name}`}</button>
    </section>;
  }
  if (reaction.kind === "ray-inspiration" || reaction.kind === "check-inspiration" || reaction.kind === "death-save-inspiration" ||
    reaction.kind === "maneuver-inspiration" || reaction.kind === "spell-check-inspiration") {
    const response = reaction.kind === "death-save-inspiration" ? "inspire-save"
      : reaction.kind === "ray-inspiration" ? "inspire-ray" : "inspire-check";
     const ray = reaction.kind === "ray-inspiration" ? reaction.cast : undefined;
     const recipient = combat?.combatants.find(actor => actor.id === ray?.targetIds[0]);
     const task = reaction.kind === "check-inspiration" && reaction.skill === "encounter-task"
       ? combat?.layout?.tasks?.find(task => task.id === reaction.taskId) : undefined;
    return <section className="combat-actions" aria-label="Bardic Inspiration">
      {reaction.kind === "death-save-inspiration"
        ? <p>Death save: {reaction.roll.total} (natural {reaction.roll.natural}). Add your die? A natural 1 or 20 keeps its special effect.</p>
        : reaction.kind === "spell-check-inspiration"
        ? <p>{reaction.challenge.spell === "minor_illusion" ? "Investigation" : reaction.challenge.spell === "maze" ? "Intelligence"
          : reaction.challenge.spell === "black_tentacles" && reaction.challenge.ability === "dex" ? "Dexterity" : "Strength"} against{" "}
          {SPELLS[reaction.challenge.spell].name}: {reaction.roll.total}. Add your die?</p>
        : reaction.kind === "maneuver-inspiration"
        ? <p>{reaction.attempt.kind === "escape-grapple"
          ? (combatant?.grapple && "engulfed" in combatant.grapple && combatant.grapple.engulfed ? "Strength"
            : reaction.attempt.skill === "acrobatics" ? "Acrobatics" : "Athletics") + " to escape"
          : `Athletics to ${reaction.attempt.kind === "hold-grapple" ? "hold" : reaction.attempt.kind}`} {attackerName}: {reaction.roll.total}. Add your die?</p>
         : reaction.kind === "check-inspiration"
         ? <p>{task ? `${ENCOUNTER_TASK_LABELS[task.kind]}: ${task.name}` :
           { stealth: "Stealth", perception: "Perception", medicine: "Medicine", "encounter-task": "Encounter task" }[reaction.skill]} roll: {reaction.roll.total}. Add your die before learning the result?</p>
        : <p>{SPELLS[reaction.cast.spell].name}{recipient && ` against ${recipient.name}`}: {reaction.attack.total}.
          {reaction.cast.targetIds.length === 1 ? " Final attack." : ` Attacks left after this roll: ${reaction.cast.targetIds.length - 1}.`}</p>}
      {isOwner && <button type="button" className="primary-button" disabled={disabled}
        onClick={() => onRespond({ id: reaction.id, response })}>Spend inspiration (d{combatant?.inspiration?.sides})</button>}
      <button type="button" className="ghost-button" disabled={disabled}
        onClick={() => onRespond({ id: reaction.id, response: "pass" })}>{isOwner ? "Keep the die" : `Pass for ${target.name}`}</button>
    </section>;
  }
  if (reaction.kind === "cleansing-touch") {
    return <section className="combat-actions" aria-label="Cleansing Touch">
      <p>{attackerName} offers to end {SPELLS[reaction.effect].name} on {target.name}. This costs no reaction.</p>
      {isOwner && <button type="button" className="primary-button" disabled={disabled}
        onClick={() => onRespond({ id: reaction.id, response: "accept-cleansing-touch" })}>Accept Cleansing Touch</button>}
      <button type="button" className="ghost-button" disabled={disabled}
        onClick={() => onRespond({ id: reaction.id, response: "pass" })}>{isOwner ? "Decline" : `Decline for ${target.name}`}</button>
    </section>;
  }
  if (reaction.kind === "retaliation") {
    return <section className="combat-actions" aria-label={reaction.giantKiller ? "Giant Killer" : "Retaliation"}>
      <p>{reaction.giantKiller ? `${attackerName} attacked ${target.name} within 5 feet. Spend a reaction to attack back?`
        : `${attackerName} damaged ${target.name} within 5 feet. Spend a reaction to make one melee attack?`}</p>
      {isOwner && <button type="button" className="primary-button" disabled={disabled}
        onClick={() => onRespond({ id: reaction.id, response: "retaliate" })}>{reaction.giantKiller ? "Use Giant Killer" : "Retaliate"}</button>}
      <button type="button" className="ghost-button" disabled={disabled}
        onClick={() => onRespond({ id: reaction.id, response: "pass" })}>{isOwner ? "Pass" : `Pass for ${target.name}`}</button>
    </section>;
  }
  if (reaction.kind === "slow-fall") {
    const feet = reaction.falling.find(({ targetId }) => targetId === target.id)?.feet;
    return <section className="combat-actions" aria-label="Slow Fall">
      <p>{target.name} is falling {feet} feet. Spend a reaction to reduce falling damage by {5 * target.level}?</p>
      {isOwner && <button type="button" className="primary-button" disabled={disabled}
        onClick={() => onRespond({ id: reaction.id, response: "slow-fall" })}>Use Slow Fall</button>}
      <button type="button" className="ghost-button" disabled={disabled}
        onClick={() => onRespond({ id: reaction.id, response: "pass" })}>{isOwner ? "Pass" : `Pass for ${target.name}`}</button>
    </section>;
  }
  if (reaction.kind === "ready-move") {
    const paths = combat && combatant && isOwner ? readiedMovementPaths(combat, combatant, route) : null;
    const canAdd = Boolean(paths?.length && route.length < MAX_READIED_PATHS);
    return <section className="combat-actions" aria-label="Readied movement">
      {automaticSummary && <p>{automaticSummary}</p>}
      <p>{target.name}’s trigger happened: “{combatant?.readiedMove?.trigger}”</p>
      {isOwner && <>
        {route.length > 0 && <p>Route: {route.map((zoneId) => combat?.layout?.zones.find(({ id }) => id === zoneId)?.name ?? zoneId).join(" → ")}</p>}
        <label className="field"><span>Destination for readied movement</span>
          <select value="" onChange={(event) => {
            const zoneId = event.target.value;
            if (zoneId) setRoute([...route, zoneId]);
          }} disabled={disabled || !canAdd}>
            <option value="">{canAdd ? "Add a destination" : "No more reachable destinations"}</option>
            {paths?.map(({ zoneId, name, feet, moveCost }) => <option key={zoneId} value={zoneId}>
              {name} · {feet} ft{moveCost > feet ? ` (${moveCost} ft movement)` : ""}
            </option>)}
          </select>
        </label>
        {route.length > 0 && <button className="ghost-button" type="button" disabled={disabled}
          onClick={() => setRoute(route.slice(0, -1))}>Remove last path</button>}
      </>}
      {isOwner && <button className="primary-button" type="button" disabled={disabled || !paths || !route.length}
        onClick={() => onRespond({ id: reaction.id, response: "ready-move", zoneIds: route })}>
        Move as a reaction
      </button>}
      <button className="ghost-button" type="button" disabled={disabled} onClick={() => onRespond({ id: reaction.id, response: "pass" })}>
        {isOwner ? "Pass" : `Pass for ${target.name}`}
      </button>
    </section>;
  }
  if (reaction.kind === "ready-spell" && reaction.spellRoll) {
    return <section className="combat-actions">
      <p>{target.name} rolled {reaction.spellRoll.attack.total} for {SPELLS[reaction.spellRoll.spell].name}.</p>
      {isOwner && <button type="button" className="primary-button" disabled={disabled}
        onClick={() => onRespond({ id: reaction.id, response: "finish-ready-spell", spendInspiration: true })}>Use Bardic Inspiration</button>}
      <button type="button" className="ghost-button" disabled={disabled}
        onClick={() => onRespond({ id: reaction.id, response: "finish-ready-spell", spendInspiration: false })}>Keep the roll</button>
    </section>;
  }
  if (reaction.kind === "ready-attack" && reaction.bardicRoll) {
    return <section className="combat-actions">
      <p>{target.name} rolled {reaction.bardicRoll.attack.total} on the readied attack.</p>
      {isOwner && <button type="button" className="primary-button" disabled={disabled}
        onClick={() => onRespond({ id: reaction.id, response: "finish-ready-attack", spendInspiration: true })}>Use Bardic Inspiration</button>}
      <button type="button" className="ghost-button" disabled={disabled}
        onClick={() => onRespond({ id: reaction.id, response: "finish-ready-attack", spendInspiration: false })}>Keep the roll</button>
    </section>;
  }
   if ((reaction.kind === "ready-attack" || reaction.kind === "opportunity") && reaction.hit) {
     const weapon = characterWeapon(target, combatant, false, false, false, false, reaction.hit.naturalAttack, mounted);
    const ready = reaction.kind === "ready-attack";
    const response = ready ? "roll-ready-damage" : "roll-opportunity-damage";
    const victimId = reaction.kind === "ready-attack" ? reaction.hit.victimId : reaction.attackerId;
    const victim = combat?.combatants.find(({ id }) => id === victimId)?.name ?? attackerName;
    return (
      <section className="combat-actions" aria-label={ready ? "Readied attack damage" : "Opportunity attack damage"}>
        <p>{target.name} {reaction.hit.critical ? "scores a critical hit on" : "hits"} {victim} with {weapon.name}.</p>
        {!weapon.range && hasImprovedDivineSmite(target) && (
          <p>Improved Divine Smite adds {reaction.hit.critical ? "2d8" : "1d8"} radiant damage.</p>
        )}
        {isOwner && (
          <>
            <DivineSmiteControls character={target} critical={reaction.hit.critical} disabled={disabled}
              onSmite={(smiteSlot) => onRespond({ id: reaction.id, response, smiteSlot })} />
            <StunningStrikeControl character={target} disabled={disabled}
              onStun={() => onRespond({ id: reaction.id, response, stunningStrike: true })} />
          </>
        )}
        <button className="primary-button" type="button" disabled={disabled}
          onClick={() => onRespond({ id: reaction.id, response })}>Roll damage</button>
      </section>
    );
  }
  if (reaction.kind === "ready-attack" || reaction.kind === "ready-spell") {
    const holding = reaction.kind === "ready-spell" ? combatant?.concentration : undefined;
     const base = holding?.readiedTrigger ? spellForCaster(target, SPELLS[holding.spell]) : undefined;
     const spell = base && holding?.readiedMetamagic ? readyMetamagicSpell(target, base, holding.readiedMetamagic, true) : base;
     const spellReaction = reaction.kind === "ready-spell";
     const projectile = !spellReaction && combatant ? throwableWeapon(target, combatant) : undefined;
     const canThrow = Boolean(projectile && projectile.remaining > 0 && (!projectile.pact || (combat?.layout && combatant?.zoneId)));
     const thrown = canThrow && (throwReadyWeapon || projectile?.automatic);
      const form = !spellReaction && combatant ? wildShapeStats(combatant) : undefined;
      const needsProne = typeof naturalAttack === "number" && form?.alternateMelee?.[naturalAttack]?.proneTargetOnly;
      const weapon = characterWeapon(target, combatant, false, false, thrown, false, naturalAttack, mounted);
     const canRespond = combat && combatant && isOwner && (spellReaction ? (spell && canReleaseReadiedSpell(combat, combatant))
       : !(weapon.twoHanded && target.supplies?.equipment?.shield));
     const range = spell ? spellRangeFeet(spell) ?? 0 : combat && combatant ? weaponDistanceLimit(combat, combatant, weapon) : 0;
     const canTargetSelf = spell?.resolution === "heal" || spell?.resolution === "ward" ||
       spell?.resolution === "restore" || spell?.key === "invisibility" || spell?.key === "bless";
     const targets = canRespond ? combat.combatants.filter((candidate) =>
        (candidate.id !== combatant.id || canTargetSelf) &&
       !combatTargetBlocker(combat, combatant, candidate, spell) &&
       (!needsProne || combatConditions(candidate).includes("prone")) &&
      (encounterEffectDistance(combat, combatant, candidate) ?? 0) <= range) : [];
     const selected = targets.find(({ id }) => id === readyTargetId);
     const restorable = selected && spell?.resolution === "restore"
       ? spell.restores?.filter(condition => combatConditions(selected).includes(condition)) ?? [] : undefined;
     const conditionToRestore = restorable?.find(condition => condition === restoreCondition) ??
       (restorable?.length === 1 ? restorable[0] : undefined);
     const zoned = spellUsesZones(spell);
     const zones = canRespond && combat && combatant && spell && zoned ? spellAreaOrigins(combat, combatant, spell) : [];
     const selectedZone = zones.find(({ id }) => id === readyTargetId);
    const group = spell?.group;
     const castLevel = holding?.slotLevel ?? 0;
     const sculptLimit = spell ? sculptSpellLimit(target, spell, castLevel) : 0;
     const sculptCandidates = sculptLimit && combat && combatant && spell && selectedZone
       ? sculptSpellTargets(combat, combatant, spell, selectedZone.id, castLevel) : [];
     const sculptedIds = sculptedTargets.filter(id => sculptCandidates.some(candidate => candidate.id === id));
     const maxTargets = group && spell ? spellTargetCount(spell, target.level, castLevel) : 0;
     const canRepel = Boolean(combat?.layout && spell?.key === "eldritch_blast" && hasRepellingBlast(target));
    const allocations = groupTargets.filter(Boolean);
    const groupProblem = combat && spell && group
      ? validateSpellGroupTargets(combat, target, spell, castLevel, allocations, undefined, true) : undefined;
    return <section className="combat-actions" aria-label={spellReaction ? "Readied spell" : "Readied attack"}>
      {automaticSummary && <p>{automaticSummary}</p>}
       {spell && <div className="rule-help-row"><strong>{spell.name}</strong> <SpellHelp spell={spell} /></div>}
       <p>{target.name}’s trigger happened: “{holding?.readiedTrigger ?? combatant?.readiedAttack?.trigger}”</p>
       {isOwner && canThrow && !projectile?.automatic && <label>
         <input type="checkbox" checked={throwReadyWeapon} disabled={disabled}
           onChange={event => { setThrowReadyWeapon(event.target.checked); setReadyTargetId(""); }} />
         Throw the equipped weapon
       </label>}
       {isOwner && restorable && <label className="field"><span>Condition to remove</span>
         <select value={conditionToRestore ?? ""} disabled={disabled || !restorable.length}
           onChange={event => setRestoreCondition(restorable.find(condition => condition === event.target.value))}>
           <option value="">{restorable.length ? "Choose a condition" : "No eligible condition"}</option>
           {restorable.map(condition => <option key={condition} value={condition}>{condition}</option>)}
         </select>
       </label>}
       {isOwner && spell?.key === "blindness_deafness" && <label className="field"><span>Condition to inflict</span>
         <select value={readyCondition} disabled={disabled} onChange={event => setReadyCondition(event.target.value === "deafened" ? "deafened" : "blinded")}>
           <option value="blinded">Blindness</option><option value="deafened">Deafness</option>
         </select>
       </label>}
       {isOwner && form && (form.alternateMelee?.length || form.rangedAttack) && <label className="field">
         <span>Beast attack</span>
         <select value={naturalAttack ?? ""} disabled={disabled} onChange={event => {
           const value = event.target.value;
           setNaturalAttack(value === "" ? undefined : value === "ranged" ? value : Number(value));
           setReadyTargetId("");
         }}>
           <option value="">{form.meleeName ?? "Natural attack"}</option>
           {form.alternateMelee?.map((attack, index) => <option key={index} value={index}>{attack.meleeName}</option>)}
           {form.rangedAttack && <option value="ranged">{form.rangedAttack.name}</option>}
         </select>
       </label>}
       {isOwner && zoned && <label className="field">
         <span>{spell?.directionalArea ? "Aim zone for readied spell" : "Center zone for readied spell"}</span>
         <select value={selectedZone?.id ?? ""} onChange={event => {
           setReadyTargetId(event.target.value);
           setSculptedTargets([]);
         }} disabled={disabled}>
           <option value="">Choose a zone</option>
           {zones.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
         </select>
       </label>}
       {isOwner && sculptCandidates.length > 0 && <fieldset>
         <legend>Sculpt Spells (up to {sculptLimit})</legend>
         {sculptCandidates.map(({ id, name }) => <label key={id}>
           <input type="checkbox" checked={sculptedIds.includes(id)} disabled={disabled ||
             sculptedIds.length >= sculptLimit && !sculptedIds.includes(id)}
             onChange={event => setSculptedTargets(event.target.checked ? [...sculptedIds, id] : sculptedIds.filter(targetId => targetId !== id))} />
           {name}
         </label>)}
       </fieldset>}
       {isOwner && !group && !zoned && <label className="field"><span>Target for readied {spellReaction ? "spell" : "attack"}</span>
        <select value={selected?.id ?? ""} onChange={(event) => setReadyTargetId(event.target.value)} disabled={disabled}>
          <option value="">Choose a target</option>
          {targets.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
        </select>
      </label>}
      {isOwner && group && <>
        {Array.from({ length: maxTargets }, (_, index) => <label className="field" key={index}>
          <span>{group.kind === "darts" ? "Dart" : group.kind === "rays" ? "Spell attack" : "Target"} {index + 1}</span>
          <select value={groupTargets[index] ?? ""} disabled={disabled || !targets.length} onChange={(event) => {
            const id = event.target.value;
            setGroupTargets((previous) => Array.from({ length: maxTargets }, (_, position) => position === index ? id : previous[position] ?? ""));
          }}>
            <option value="">Choose a target</option>
            {targets.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
           </select>
           {canRepel && <label>
             <input type="checkbox" checked={Boolean(repellingBeams[index])} disabled={disabled}
               onChange={event => {
                 const push = event.target.checked;
                 setRepellingBeams(previous => Array.from({ length: maxTargets }, (_, beam) => beam === index ? push : Boolean(previous[beam])));
               }} /> Push on hit
           </label>}
         </label>)}
        {allocations.length > 0 && groupProblem && <p className="small">{groupProblem}</p>}
      </>}
       {isOwner && <button className="primary-button" type="button" disabled={disabled || !canRespond ||
         (zoned ? !selectedZone : group ? Boolean(groupProblem) : !selected || Boolean(restorable && !conditionToRestore))}
          onClick={() => {
             if (selectedZone) onRespond({ id: reaction.id, response: "ready-spell", zoneId: selectedZone.id,
               sculptedIds: sculptedIds.length ? sculptedIds : undefined });
             else if (group) onRespond({ id: reaction.id, response: "ready-spell", targetIds: allocations,
               condition: spell?.key === "blindness_deafness" ? readyCondition : undefined,
               repellingBeams: canRepel && repellingBeams.some(Boolean) ? repellingBeams : undefined });
             else if (selected) onRespond(spellReaction ? { id: reaction.id, response: "ready-spell", targetId: selected.id,
               restoreCondition: conditionToRestore }
               : { id: reaction.id, response: "ready-attack", targetId: selected.id, naturalAttack, ...(thrown && { thrown: true }) });
         }}>
         {spellReaction ? `Release ${spell?.name ?? "spell"}` : "Make readied attack"}
      </button>}
      <button className="ghost-button" type="button" disabled={disabled} onClick={() => onRespond({ id: reaction.id, response: "pass" })}>
        {isOwner ? "Pass" : `Pass for ${target.name}`}
      </button>
    </section>;
  }
  if (reaction.kind === "hellish-rebuke" && reaction.empowered) {
    const limit = empoweredDiceLimit(target);
    return <section className="combat-actions" aria-label="Empowered Hellish Rebuke">
      <p>Choose up to {limit} Hellish Rebuke damage dice to reroll for 1 sorcery point.</p>
      {isOwner && reaction.empowered.dice.map((face, index) => <label key={index}>
        <input type="checkbox" checked={empoweredDice.includes(index)}
          disabled={disabled || empoweredDice.length >= limit && !empoweredDice.includes(index)}
          onChange={event => setEmpoweredDice(event.target.checked
            ? [...empoweredDice, index] : empoweredDice.filter(die => die !== index))} /> {face}
      </label>)}
      {isOwner && <button type="button" className="primary-button" disabled={disabled || !empoweredDice.length}
        onClick={() => onRespond({ id: reaction.id, response: "empower-spell", dice: empoweredDice })}>Reroll damage</button>}
      <button type="button" className="ghost-button" disabled={disabled}
        onClick={() => onRespond({ id: reaction.id, response: "pass" })}>Keep damage</button>
    </section>;
  }
  if (reaction.kind === "feather-fall" || reaction.kind === "hellish-rebuke") {
    const feather = reaction.kind === "feather-fall";
    const spell = SPELLS[feather ? "feather_fall" : "hellish_rebuke"];
     const slots = castChoice?.slots ?? [];
    const slot = slots.includes(chosenSlot) ? chosenSlot : slots[0];
    const falling = feather ? reaction.falling.flatMap(({ targetId, feet }) => {
       const creature = castChoice?.falling?.find(({ id }) => id === targetId);
       return creature ? [{ creature, feet }] : [];
    }) : [];
    const selected = protectedChoice ?? falling.slice(0, 5).map(({ creature }) => creature.id);
    return <section className="combat-actions" aria-label={`${spell.name} reaction`}>
      <div className="rule-help-row"><strong>{spell.name}</strong> <SpellHelp spell={spell} /></div>
      <p>{feather ? "Choose up to five falling creatures in reach." : `${attackerName} just dealt damage to ${target.name}.`}</p>
       {isOwner && <>
         {metamagicControl}
        {falling.map(({ creature, feet }) => <label key={creature.id}>
          <input type="checkbox" checked={selected.includes(creature.id)} disabled={disabled || selected.length >= 5 && !selected.includes(creature.id)}
            onChange={(event) => setProtected(event.target.checked ? [...selected, creature.id] : selected.filter((id) => id !== creature.id))} />
          {creature.name} ({feet} ft)
        </label>)}
        <label className="field"><span>Spell slot</span><select value={slot ?? ""} disabled={disabled} onChange={(event) => setChosenSlot(Number(event.target.value))}>
          {slots.length === 0 && <option value="">No slots available</option>}
          {slots.map((level) => <option key={level} value={level}>{level === 0 ? "Infernal Legacy (level 2, no slot)" : `Level ${level}`}</option>)}
        </select></label>
        <button type="button" className="primary-button" disabled={disabled || slot === undefined || feather && !selected.length}
           onClick={() => slot !== undefined && onRespond({ id: reaction.id, response: "cast", slotLevel: slot, metamagic,
             protectedIds: feather ? selected : undefined })}>Cast {spell.name}</button>
      </>}
      <button type="button" className="ghost-button" disabled={disabled}
        onClick={() => onRespond({ id: reaction.id, response: "pass" })}>Pass</button>
    </section>;
  }
  if (reaction.kind === "counterspell") {
    const slots = isOwner ? counterspellResponseSlots(target, reaction.chain?.root ?? reaction) : [];
    const slot = slots.includes(chosenSlot) ? chosenSlot : slots[0];
    return (
      <section className="combat-actions" aria-label="Counterspell reaction">
        <div className="rule-help-row"><strong>Counterspell</strong> <SpellHelp spell={SPELLS.counterspell} /></div>
        <p>{attackerName} is casting {SPELLS[reaction.spell].name} {reaction.slotLevel > 0 ? `(level ${reaction.slotLevel})` : "(cantrip)"}.</p>
        {isOwner && <label className="field">
          <span>Counterspell slot</span>
          <select value={slot ?? ""} disabled={disabled || !slots.length} onChange={(event) => setChosenSlot(Number(event.target.value))}>
            {!slots.length && <option value="">No slots available</option>}
            {slots.map((level) => <option key={level} value={level}>Level {level}</option>)}
          </select>
        </label>}
        {slot !== undefined && reaction.slotLevel > slot && <p className="small">Spellcasting ability check · DC {10 + reaction.slotLevel}</p>}
        <div className="decision-actions">
          {slot !== undefined && <button className="primary-button" type="button" disabled={disabled}
            onClick={() => onRespond({ id: reaction.id, response: "counterspell", slotLevel: slot })}>Cast Counterspell</button>}
          <button className="ghost-button" type="button" disabled={disabled} onClick={() => onRespond({ id: reaction.id, response: "pass" })}>
            {isOwner ? "Pass" : `Pass for ${target.name}`}
          </button>
        </div>
      </section>
    );
  }
  if (reaction.kind === "save") {
    const reason = reaction.endTurn || reaction.grease?.trigger === "end" ? `End of turn: ${reaction.reason}`
      : reaction.grease?.trigger === "entry" ? "Entering Grease" : reaction.reason;
    if (reaction.inspired) {
      const { natural, modifier, total } = reaction.inspired;
      return <section className="combat-actions" aria-label="Inspired saving throw">
        <strong>{target.name} · {ABILITY_LABELS[reaction.ability]} save</strong>
        <p>{reason} · d20 {natural} {formatModifier(modifier)} = {total}</p>
        {isOwner && combatant?.inspiration && <button type="button" className="primary-button" disabled={disabled}
          onClick={() => onRespond({ id: reaction.id, response: "inspire-save" })}>
          Add Bardic Inspiration (1d{combatant.inspiration.sides})
        </button>}
        <button type="button" className="ghost-button" disabled={disabled}
          onClick={() => onRespond({ id: reaction.id, response: "pass" })}>Keep inspiration die</button>
      </section>;
    }
    if (reaction.failed) {
      const { natural, modifier, dc } = reaction.failed;
      const feature = saveReroll(target);
      return <section className="combat-actions" aria-label="Failed saving throw">
        <strong>{target.name} · {ABILITY_LABELS[reaction.ability]} save failed</strong>
        <p>{reason} · {natural} {formatModifier(modifier)} = {natural + modifier} vs DC {dc}</p>
        <p>A reroll replaces this result, even if it is lower.</p>
        {isOwner && feature && <button type="button" className="primary-button" disabled={disabled}
          onClick={() => onRespond({ id: reaction.id, response: "reroll-save" })}>
          Reroll with {feature}{feature === "Diamond Soul" && " · 1 ki"}
        </button>}
        <button type="button" className="ghost-button" disabled={disabled}
          onClick={() => onRespond({ id: reaction.id, response: "pass" })}>Keep failed save</button>
      </section>;
    }
    const effectSave = combat && (reaction.grease ? pendingGreaseSave(combat, reaction, target) : reaction.endTurn && pendingEndSave(combat, reaction));
    return (
      <section className="combat-actions" aria-label="Saving throw details">
        <strong>{target.name} · {ABILITY_LABELS[reaction.ability]} save</strong>
        <p>{reason} · DC {reaction.danceConcentrationId || reaction.initialSpell || reaction.endTurn || reaction.grease || reaction.monsterSave || reaction.fallFocus || reaction.hazard || reaction.playerBurst ? reaction.dc : heroDifficultyClass(reaction.dc, difficulty)}</p>
        {effectSave ? <p>Saving throw: d20 {formatModifier(effectSave.modifier)}</p> :
          <p>Your character sheet: d20 {formatModifier(savingThrowModifier(target, reaction.ability, combatant))}
            {auraBonus > 0 && ` · Aura of Protection +${auraBonus}`}</p>}
        <button className="primary-button" type="button" disabled={disabled}
          onClick={() => onRespond({ id: reaction.id, response: "roll-save" })}>
          {isOwner ? "Roll saving throw" : `Roll for ${target.name}`}
        </button>
        {isOwner && resistanceAvailable && (
          <button className="ghost-button" type="button" disabled={disabled}
            onClick={() => onRespond({ id: reaction.id, response: "roll-save", useResistance: true })}>
            Roll with Resistance (1d4)
          </button>
        )}
      </section>
    );
  }
   if (reaction.kind === "opportunity") {
     const form = combatant && wildShapeStats(combatant);
     const weapon = characterWeapon(target, combatant, false, false, false, false, naturalAttack, mounted);
     const foe = combat?.combatants.find(actor => actor.id === reaction.attackerId);
     const distance = combat && combatant && foe ? encounterEffectDistance(combat, combatant, foe) : null;
     const eligible = !weapon.range && !(weapon.twoHanded && target.supplies?.equipment?.shield) &&
       (distance ?? Infinity) <= (weapon.reach ?? 5);
    return (
      <section className="combat-actions" aria-label="Opportunity attack details">
        <p>{attackerName} is leaving {isOwner ? "your" : `${target.name}’s`} reach.</p>
        {isOwner && <p>Spend your reaction to attack with {weapon.name} ({formatModifier(weapon.attackBonus)} to hit), or pass.</p>}
        {isOwner && Boolean(form?.alternateMelee?.length) && <label className="field">
          <span>Beast attack</span>
          <select value={naturalAttack ?? ""} disabled={disabled} onChange={event =>
            setNaturalAttack(event.target.value === "" ? undefined : Number(event.target.value))}>
            <option value="">{form?.meleeName ?? "Natural attack"}</option>
             {form?.alternateMelee?.map((attack, index) => <option key={index} value={index} disabled={
               (distance ?? Infinity) > (attack.meleeReach ?? 5) ||
               Boolean(attack.proneTargetOnly && (!foe || !combatConditions(foe).includes("prone")))
             }>{attack.meleeName}</option>)}
          </select>
        </label>}
        <div className="decision-actions">
          {isOwner && (
            <button className="primary-button" type="button" disabled={disabled || !eligible}
              onClick={() => onRespond({ id: reaction.id, response: "opportunity-attack", naturalAttack })}>Make opportunity attack</button>
          )}
          <button className="ghost-button" type="button" disabled={disabled}
            onClick={() => onRespond({ id: reaction.id, response: "pass" })}>
            {isOwner ? "Pass" : `Pass for ${target.name}`}
          </button>
        </div>
      </section>
    );
  }
  if (reaction.kind === "deflect-missiles" || reaction.kind === "return-missile") {
    const caught = reaction.kind === "return-missile";
    const targets = caught && combat && combatant ? missileTargets(combat, combatant) : [];
    return <section className="combat-actions" aria-label="Deflect Missiles">
      <strong>Deflect Missiles</strong>
      <p>{caught ? `${target.name} caught the missile. Spend 1 ki to throw it (20/60 ft.) or pass.`
        : `${attackerName} hit ${target.name}. Use a reaction to reduce damage by 1d10${formatModifier(target.level + abilityModifier(target.abilities.dex))}.`}</p>
      <div className="decision-actions">
        {isOwner && !caught && <button type="button" className="primary-button" disabled={disabled}
          onClick={() => onRespond({ id: reaction.id, response: "deflect-missiles" })}>Deflect Missiles</button>}
        {isOwner && targets.map(enemy => <button type="button" className="primary-button" key={enemy.id} disabled={disabled}
          onClick={() => onRespond({ id: reaction.id, response: "return-missile", targetId: enemy.id })}>
          Return missile · {enemy.name} · 1 ki
        </button>)}
        <button type="button" className="ghost-button" disabled={disabled}
          onClick={() => onRespond({ id: reaction.id, response: "pass" })}>{isOwner ? "Pass" : `Pass for ${target.name}`}</button>
      </div>
    </section>;
  }
  const missiles = reaction.kind === "magic-missile-shield";
  const shield = reaction.kind === "shield" || missiles;
  const label = shield ? "Shield reaction" : "Uncanny Dodge";
   const slots = castChoice?.slots ?? [];
  const slot = slots.includes(chosenSlot) ? chosenSlot : slots[0];
  const critical = !missiles && reaction.attack.natural >= (reaction.heroWeapon?.criticalThreshold ?? 20);
  const stillHits = !missiles && reaction.attack.total >= reaction.targetAc + SHIELD_AC_BONUS;
  const incomingSpell = !missiles && (reaction.monsterSpell?.key ?? reaction.heroSpell?.key ?? reaction.heroRays?.spell);

  return (
    <section className="combat-actions" aria-label={label}>
      <div className="rule-help-row">
        <strong>{label}</strong>
        {isOwner && (shield
          ? <SpellHelp spell={SPELLS.shield} />
          : <RuleHelp name="Uncanny Dodge" description={classAbilityHelp.uncannyDodge} />)}
      </div>
      <p>
        {missiles ? `${attackerName} targets ${target.name} with Magic Missile.` : <>
          {attackerName} rolled {reaction.attack.total}{incomingSpell ? ` with ${SPELLS[incomingSpell].name}` : ""} against {target.name}&rsquo;s AC {reaction.targetAc}.
          {shield && critical && " This critical hit still hits through Shield."}
          {shield && !critical && stillHits && " This roll still hits through Shield."}
        </>}
      </p>
      {isOwner && shield && (
        <>
           <p className="muted small">{missiles ? "Shield blocks the darts targeting you." : `Shield adds +${SHIELD_AC_BONUS} AC against this attack and until your next turn.`}</p>
           {metamagicControl}
          <label className="field">
            <span>Spell slot</span>
            <select value={slot ?? ""} disabled={disabled || !slots.length} onChange={(event) => setChosenSlot(Number(event.target.value))}>
              {!slots.length && <option value="">No slots available</option>}
              {slots.map((level) => <option key={level} value={level}>Level {level} ({remainingSlots(target, level)} left)</option>)}
            </select>
          </label>
        </>
      )}
      {isOwner && !shield && <p className="muted small">Use your reaction to halve this attack’s damage.</p>}
      <div className="decision-actions">
        {slot !== undefined && (
           <button className="primary-button" type="button" disabled={disabled}
             onClick={() => onRespond({ id: reaction.id, response: "cast", slotLevel: slot, metamagic })}>
            Cast Shield
          </button>
        )}
        {isOwner && !shield && (
          <button className="primary-button" type="button" disabled={disabled}
            onClick={() => onRespond({ id: reaction.id, response: "uncanny-dodge" })}>
            Use Uncanny Dodge
          </button>
        )}
        <button className="ghost-button" type="button" disabled={disabled} onClick={() => onRespond({ id: reaction.id, response: "pass" })}>
          {isOwner ? "Pass" : `Pass for ${target.name}`}
        </button>
      </div>
    </section>
  );
}
