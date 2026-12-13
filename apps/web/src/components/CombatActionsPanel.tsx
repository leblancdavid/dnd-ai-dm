import { useId, useState, type FormEvent } from "react";
import { ABILITY_LABELS, EnergyDamageTypeSchema, characterSupplies, combatantReadiness, type Character, type CombatActionInput, type Combatant, type CombatState, type DamageType, type EnergyDamageType, type RestorableCondition } from "@dnd/shared";
import {
  actionSurgeRemaining,
  areaUpcastDamageTypes,
  characterSpells,
  characterWeapon,
  shillelaghWeapon,
  combatActionTargets,
  combatConditions,
  combatSpellSlotLevels,
  combatTargetBlocker,
  combatTurn,
  currentCombatant,
  dancingLightsBlocker,
  encounterDestinations,
  encounterEffectDistance,
  formatModifier,
  hidingObservers,
  isEncounterExit,
  isConcentratingOn,
  inspirationDie,
  inspirationTargets,
  inspirationUses,
  layOnHandsRemaining,
  layOnHandsTargets,
  maneuverTargets,
  minorIllusionOptions,
  attachedStirgesInReach,
  venomSleepTargets,
  nearbyEnemies,
  opportunityAttackers,
  parseDice,
  rageDamage,
  remainingMovement,
  remainingSlots,
  retreatMovementCost,
  rageUses,
  rollCantripSource,
  shoveDestinations,
  spellAreaOrigins,
  spellAreaTargets,
  spellUsesZones,
  spellAreaDamageExpressions,
  spellAttackBonus,
  spellChainSecondaryTargets,
  spellTeleportCompanions,
  spellcastingModifier,
  spellDamageExpression,
  spellHealingExpression,
  spellRangeFeet,
  spellTemporaryHpExpression,
  spellTargetCount,
  spendCombatAction,
  spendWeaponAttack,
  stabilizationTargets,
  standUpCost,
  supportsCombatSpell,
  validateSpellGroupTargets,
  weaponAttacksPerAction,
  type Spell,
} from "@dnd/rules-engine";
import CombatEnemyOptions, { combatEnemyLabels } from "./CombatEnemyOptions";
import LayOnHandsControls from "./LayOnHandsControls";
import DieIcon from "./DieIcon";

const categories = ["Attacks", "Spells", "Class abilities", "Defense & movement", "Support & items"] as const;

function targetHealth(target: Combatant) {
  return target.kind === "monster" ? combatantReadiness(target) : `${target.hp}/${target.maxHp} HP`;
}

function actionDice(
  character: Character,
  weapon: ReturnType<typeof characterWeapon>,
  spell: Spell | undefined,
  slotLevel: number,
  raging: boolean,
  stabilize: boolean,
  upcastDamageType?: DamageType,
) {
  if (stabilize) return "d20 Medicine check";
  if (!spell) {
    const damage = parseDice(weapon.damage);
    const rageBonus = raging && weapon.ability === "str" && !weapon.range ? rageDamage(character.level) : 0;
    const onHit = damage ? ` · ${damage.count}d${damage.sides}${formatModifier(weapon.modifier + rageBonus)} damage on hit` : "";
    return `d20${formatModifier(weapon.attackBonus)} to hit${onHit}`;
  }
  const healing = spellHealingExpression(spell, slotLevel, spellcastingModifier(character) ?? 0);
  if (healing) return `${healing} healing`;
  const temporary = spellTemporaryHpExpression(spell, slotLevel);
  if (temporary) return `${temporary} temporary HP`;
  if (spell.group?.kind === "darts") return `${spell.damage} ${spell.damageType} per dart · one shared roll`;
  if (spellUsesZones(spell) && spell.saveAbility) {
    const damage = spellAreaDamageExpressions(spell, character.level, slotLevel, upcastDamageType)
      .map(({ type, expression }) => `${expression} ${type}`).join(" + ");
    return `Target ${ABILITY_LABELS[spell.saveAbility]} save (d20) · ${damage} damage`;
  }
  const damage = spellDamageExpression(spell, character.level, slotLevel);
  if (spell.resolution === "attack") {
    const onHit = damage ? ` · ${damage} damage on hit` : "";
    const attacks = spell.group?.kind === "rays" ? `${spellTargetCount(spell, character.level, slotLevel)} × ` : "";
    return `${attacks}d20${formatModifier(spellAttackBonus(character) ?? 0)} to hit${onHit}`;
  }
  if (spell.saveAbility) return `Target ${ABILITY_LABELS[spell.saveAbility]} save (d20)${damage ? ` · ${damage} damage roll` : ""}`;
  return damage ? `${damage} damage` : null;
}

interface Props {
  character: Character;
  combat: CombatState;
  disabled: boolean;
  onAction: (input: CombatActionInput) => void;
}

export default function CombatActionsPanel({ character, combat, disabled, onAction }: Props) {
  const [choice, setChoice] = useState("attack");
  const [category, setCategory] = useState<typeof categories[number]>("Attacks");
  const [selectionId, setSelectionId] = useState("");
  const [groupSelections, setGroupSelections] = useState<string[]>([]);
  const [chosenSlot, setChosenSlot] = useState(0);
  const [chosenDamageType, setChosenDamageType] = useState<DamageType>();
  const [condition, setCondition] = useState<"blinded" | "deafened">("blinded");
  const [chosenRestoration, setChosenRestoration] = useState<RestorableCondition>();
  const [chosenEnergyType, setChosenEnergyType] = useState<EnergyDamageType>("fire");
  const [companionId, setCompanionId] = useState("");
  const [destination, setDestination] = useState("");
  const [pushZone, setPushZone] = useState("");
  const [inspirationTarget, setInspirationTarget] = useState("");
  const [reckless, setReckless] = useState(false);
  const [selectedGuidance, setSelectedGuidance] = useState<string>();
  const [illusionKind, setIllusionKind] = useState<"image" | "sound">("image");
  const [illusionDescription, setIllusionDescription] = useState("");
  const dicePreviewId = useId();
  const turn = combatTurn(combat);
  const actor = currentCombatant(combat);
  const guidanceId = actor && rollCantripSource(combat, actor.id, "guidance")?.concentration?.id;
  const useGuidance = Boolean(guidanceId && selectedGuidance === guidanceId);
  const enemyLabels = combatEnemyLabels(combat);
  const supplies = characterSupplies(character);
  const bonusUsed = turn.bonusSpell || turn.bonusActionUsed;
  const injured = actor && actor.hp < actor.maxHp;
  const spells = characterSpells(character).filter(supportsCombatSpell);
  const stabilize = choice === "stabilize";
  const shove = choice === "shove";
  const grapple = choice === "grapple";
  const help = choice === "help";
  const allies = actor ? stabilizationTargets(combat, actor) : [];
  const spell = spells.find(({ key }) => key === choice);
  const usesTargetForm = category === "Attacks" || (category === "Spells" && Boolean(spell)) || category === "Support & items";
  const selfSpell = spell?.range === "self";
  const groupSpell = spell?.group ? spell : undefined;
  const areaSpell = spellUsesZones(spell) ? spell : undefined;
  const origins = actor && areaSpell ? spellAreaOrigins(combat, actor, areaSpell) : [];
  const origin = origins.find(({ id }) => id === selectionId);
  const placingLights = areaSpell?.key === "dancing_lights";
  const placingIllusion = areaSpell?.key === "minor_illusion";
  const illusions = actor ? minorIllusionOptions(combat, actor) : [];
  const additionalLightZones = groupSelections.filter(Boolean);
  const lightsError = placingLights && actor && origin
    ? dancingLightsBlocker(combat, actor, [origin.id, ...additionalLightZones]) : undefined;
  const companions = actor && areaSpell ? spellTeleportCompanions(combat, actor, areaSpell) : [];
  const companion = companions.find(({ id }) => id === companionId);
  const areaTargets = origin && areaSpell ? spellAreaTargets(combat, origin.id, areaSpell) : [];
  const budget = choice === "attack" || shove || grapple ? spendWeaponAttack(turn, character) : spendCombatAction(turn, spell);
  const actionAvailable = spendCombatAction(turn).ok;
  const targets = areaSpell && groupSpell && actor ? areaTargets.filter((candidate) => !combatTargetBlocker(combat, actor, candidate, groupSpell))
    : stabilize ? allies : (shove || grapple) && actor ? maneuverTargets(combat, actor, character, shove ? "shove" : "grapple")
    : help && actor ? nearbyEnemies(combat, actor) : combatActionTargets(combat, spell);
  const weapon = characterWeapon(character, actor ?? undefined);
  const heldTarget = actor && combat.combatants.find(({ grapple }) => grapple?.sourceId === actor.id);
  const monsterGrapple = actor?.grapple && "escapeDc" in actor.grapple ? actor.grapple : undefined;
  const handsBlocked = Boolean(choice === "attack" && weapon.twoHanded && heldTarget);
  const canBeReckless = character.className === "barbarian" && character.level >= 2 && weapon.ability === "str" && !weapon.range;
  const cunningAction = character.className === "rogue" && character.level >= 2;
  const expeditiousDash = actor && isConcentratingOn(actor, "expeditious_retreat");
  const canHide = Boolean(actor && hidingObservers(combat, actor).length);
  const bardTargets = character.className === "bard" && actor ? inspirationTargets(combat, actor) : [];
  const bardTarget = bardTargets.find(({ id }) => id === inspirationTarget);
  const bardUses = Math.max(0, inspirationUses(character) - (supplies.inspirationSpent ?? 0));
  const rageRemaining = Math.max(0, rageUses(character.level) - (supplies.rageSpent ?? 0));
  const surgeRemaining = actionSurgeRemaining(character);
  const range = stabilize || shove || grapple || help ? 5 : spell ? spellRangeFeet(spell) : weapon.longRange ?? weapon.range ?? 5;
  const targetOptions = targets.filter(({ id }) => spell?.key !== "produce_flame" || combat.layout || id !== actor?.id).map((candidate) => {
    const distance = actor ? encounterEffectDistance(combat, actor, candidate) : null;
    return { candidate, distance, inRange: Boolean(areaSpell) || distance === null || (range !== null && distance <= range) };
  });
  const chain = groupSpell?.group?.kind === "chain" ? groupSpell : undefined;
  const chainPrimary = chain && targetOptions.find(({ candidate, inRange }) => inRange && candidate.id === groupSelections[0])?.candidate;
  const jumpOptions = chain && chainPrimary ? spellChainSecondaryTargets(combat, chain, chainPrimary).map((candidate) => ({
    candidate, distance: encounterEffectDistance(combat, chainPrimary, candidate), inRange: true,
  })) : [];
  const target = targetOptions.find(({ candidate, inRange }) => inRange && candidate.id === (selfSpell ? actor?.id : selectionId))?.candidate;
  const restoreChoices = target && spell?.resolution === "restore"
    ? spell.restores?.filter((status) => combatConditions(target).includes(status)) ?? []
    : [];
  const restoreCondition = restoreChoices.find((status) => status === chosenRestoration) ?? restoreChoices[0];
  const energyType = spell?.key === "protection_from_energy" ? chosenEnergyType : undefined;
  const pushOptions = shove && actor && target ? shoveDestinations(combat, actor, target) : [];
  const pushDestination = pushOptions.find(({ zoneId }) => zoneId === pushZone)?.zoneId;
  const destinations = actor ? encounterDestinations(combat, actor) : [];
  const movement = actor ? remainingMovement(combat, actor) : 0;
  const retreatCost = actor ? retreatMovementCost(actor, combat) : 0;
  const path = destinations.find(({ zoneId, moveCost, movement }) => zoneId === destination && moveCost <= movement);
  const zone = combat.layout?.zones.find(({ id }) => id === actor?.zoneId);
  const atExit = actor ? isEncounterExit(combat, actor) : false;
  const moveThreats = actor && path ? opportunityAttackers(combat, actor, path.zoneId) : [];
  const retreatThreats = actor && atExit ? opportunityAttackers(combat, actor, null) : [];
  const slots = spell ? combatSpellSlotLevels(character, spell) : [];
  const slotLevel = slots.includes(chosenSlot) ? chosenSlot : slots[0];
  const noSlot = Boolean(spell && spell.level > 0 && slotLevel === undefined);
  const damageTypes = areaSpell ? areaUpcastDamageTypes(areaSpell, slotLevel ?? 0) : [];
  const upcastDamageType = damageTypes.find((type) => type === chosenDamageType) ?? damageTypes[0];
  const groupCount = groupSpell ? spellTargetCount(groupSpell, character.level, slotLevel ?? groupSpell.level) : 0;
  const groupTargets = groupSelections.slice(0, groupCount).filter(Boolean);
  const groupError = groupSpell
    ? validateSpellGroupTargets(combat, character, groupSpell, slotLevel ?? groupSpell.level, groupTargets, origin?.id)
    : undefined;
  const groupReady = Boolean(groupSpell && !groupError);
  const holdingFlame = spell?.key === "produce_flame" && target?.id === actor?.id;
  const dice = noSlot || help || holdingFlame ? null : shove || grapple ? "Athletics vs. target Athletics or Acrobatics"
    : spell?.key === "light" && target?.kind === "monster" ? "Target Dexterity save (d20)"
    : actionDice(character, weapon, spell, slotLevel ?? 0, Boolean(actor?.rage), stabilize, upcastDamageType);

  const chooseAction = (action: string, targetId = "") => {
    setChoice(action);
    setSelectionId(targetId);
    const chosen = spells.find(({ key }) => key === action);
    const slots = chosen && combatSpellSlotLevels(character, chosen);
    setGroupSelections(targetId && chosen?.group?.kind === "darts" && slots?.length
      ? Array<string>(spellTargetCount(chosen, character.level, slots[0])).fill(targetId) : []);
    setChosenSlot(0);
    setChosenDamageType(undefined);
    setCondition("blinded");
    setChosenRestoration(undefined);
    setChosenEnergyType("fire");
    setCompanionId("");
    setPushZone("");
  };

  const moveTo = (zoneId: string) => {
    setDestination("");
    onAction({ kind: "move", turnId: turn.id, zoneId, expectedMovementSpent: turn.movementSpent ?? 0 });
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!usesTargetForm || disabled || !budget.ok || noSlot || handsBlocked || (spell && actor?.rage)) return;
    if (groupSpell) {
      if (groupReady) onAction({
        kind: "multi-spell", turnId: turn.id, spell: groupSpell.key, targetIds: groupTargets, slotLevel, zoneId: origin?.id,
        ...(groupSpell.key === "blindness_deafness" && { condition }),
      });
      return;
    }
    if (areaSpell && origin) {
      if (lightsError || (placingIllusion && !illusionDescription.trim())) return;
      onAction({
        kind: "area-spell", turnId: turn.id, spell: areaSpell.key, zoneId: origin.id, slotLevel, upcastDamageType, companionId: companion?.id,
        ...(placingLights && { additionalLightZones }),
        ...(placingIllusion && { minorIllusion: { kind: illusionKind, description: illusionDescription } }),
      });
      return;
    }
    if (!target) return;
    if (shove || grapple || help) {
      onAction(shove ? { kind: "shove", turnId: turn.id, targetId: target.id, zoneId: pushDestination, useGuidance }
        : grapple ? { kind: "grapple", turnId: turn.id, targetId: target.id, useGuidance }
          : { kind: "help", turnId: turn.id, targetId: target.id });
      return;
    }
    onAction(stabilize
      ? { kind: "stabilize", turnId: turn.id, targetId: target.id }
      : spell
      ? { kind: "spell", turnId: turn.id, spell: spell.key, targetId: target.id, slotLevel, restoreCondition, energyType }
      : { kind: "attack", turnId: turn.id, targetId: target.id, reckless: reckless && canBeReckless && !turn.weaponAttacks });
  };

  const incapacitatingCondition = actor && combatConditions(actor)
    .find((status) => status === "paralyzed" || status === "petrified" || status === "stunned" || status === "unconscious");
  if (incapacitatingCondition) {
    return (
      <div className="combat-actions">
        <p className="small">You are {incapacitatingCondition} and cannot act.</p>
        <button className="ghost-button" type="button" disabled={disabled}
          onClick={() => onAction({ kind: "end-turn", turnId: turn.id })}>
          End turn
        </button>
      </div>
    );
  }

  return (
    <form className="combat-actions" onSubmit={submit} aria-label="Combat actions">
      <div className="combat-action-status">
        <strong>Combat actions</strong>
        <span>
          {turn.weaponAttacks && weaponAttacksPerAction(character) > 1
            ? `Attacks ${turn.weaponAttacks}/${weaponAttacksPerAction(character)}`
            : `Action ${turn.action ? "used" : "available"}`}
          {turn.actionSurged && ` · Surge action ${turn.surgeAction ? "used" : "available"}`}
          {turn.surgeWeaponAttacks ? ` (${turn.surgeWeaponAttacks}/${weaponAttacksPerAction(character)} attacks)` : ""}
          {" · "}Bonus action {bonusUsed ? "used" : "available"}
        </span>
      </div>
      <div className="combat-action-buttons" role="group" aria-label="Action category">
        {categories.map((item) => (
          <button key={item} type="button" className={category === item ? "primary-button" : "ghost-button"}
            aria-pressed={category === item} onClick={() => {
              if (item === category) return;
              setCategory(item);
              chooseAction(item === "Spells" ? spells[0]?.key ?? "" : item === "Support & items" ? "help" : "attack");
            }}>{item}</button>
        ))}
      </div>
      {actor && <details className="combat-enemies">
        <summary>Browse actions by enemy</summary>
        <CombatEnemyOptions character={character} combat={combat} actor={actor} enemyLabels={enemyLabels}
          disabled={disabled}
          onChoose={(action, enemyId) => {
            setCategory(spells.some(({ key }) => key === action) ? "Spells" : action === "help" ? "Support & items" : "Attacks");
            chooseAction(action, enemyId);
          }}
          onMove={moveTo} />
      </details>}
      {category === "Defense & movement" && <button
        className="ghost-button"
        type="button" title="Attacks you can see have disadvantage against you, and you have advantage on Dexterity saves until your next turn."
        disabled={disabled || !actionAvailable}
        onClick={() => onAction({ kind: "dodge", turnId: turn.id })}
      >
        Dodge (action)
      </button>}
      {guidanceId && category !== "Spells" && category !== "Class abilities" && (
        <label>
          <input type="checkbox" checked={useGuidance} disabled={disabled}
            onChange={(event) => setSelectedGuidance(event.target.checked ? guidanceId : undefined)} />
          {" "}Add Guidance (1d4) to my next ability check
        </label>
      )}
      {category === "Support & items" && <button className="ghost-button" type="button" disabled={disabled || !actionAvailable}
        title="Make a Perception check to find hidden creatures."
        onClick={() => onAction({ kind: "search", turnId: turn.id, useGuidance })}>
        Search (action)
      </button>}
      {category === "Support & items" && illusions.map(({ illusion, investigate, touch }) => (
        <div className="combat-action-buttons" key={illusion.id}>
          <span className="small">{illusion.kind === "sound" ? "Sound" : "Image"}: {illusion.description}</span>
          {investigate && <button className="ghost-button" type="button" disabled={disabled || !actionAvailable}
            onClick={() => onAction({ kind: "inspect-minor-illusion", turnId: turn.id, illusionId: illusion.id, method: "investigate", useGuidance })}>
            Investigate (action)
          </button>}
          {touch && <button className="ghost-button" type="button" disabled={disabled || !actionAvailable}
            onClick={() => onAction({ kind: "inspect-minor-illusion", turnId: turn.id, illusionId: illusion.id, method: "touch" })}>
            Touch image (action)
          </button>}
        </div>
      ))}
      {category === "Support & items" && actor && attachedStirgesInReach(combat, actor).map(({ id, name }) => (
        <button className="ghost-button" type="button" key={id} disabled={disabled || !actionAvailable}
          onClick={() => onAction({ kind: "detach-stirge", turnId: turn.id, targetId: id })}>
          Detach {name} (action)
        </button>
      ))}
      {category === "Support & items" && actor && venomSleepTargets(combat, actor).map(({ id, name }) => (
        <button className="ghost-button" type="button" key={id} disabled={disabled || !actionAvailable}
          onClick={() => onAction({ kind: "wake-venom", turnId: turn.id, targetId: id })}>
          Wake {name} (action)
        </button>
      ))}
      {category === "Spells" && actor?.minorIllusion && (
        <button className="ghost-button" type="button" disabled={disabled || !actionAvailable}
          onClick={() => onAction({ kind: "dismiss-minor-illusion", turnId: turn.id })}>
          Dismiss Minor Illusion (action)
        </button>
      )}
      {category === "Spells" && actor?.lightSpell && (
        <button className="ghost-button" type="button" disabled={disabled || !actionAvailable}
          onClick={() => onAction({ kind: "dismiss-light", turnId: turn.id, spell: "light" })}>
          Dismiss Light (action)
        </button>
      )}
      {category === "Spells" && actor?.produceFlameExpiresRound !== undefined && (
        <button className="ghost-button" type="button" disabled={disabled || !actionAvailable}
          onClick={() => onAction({ kind: "dismiss-light", turnId: turn.id, spell: "produce_flame" })}>
          Extinguish flame (action)
        </button>
      )}
      {category === "Spells" && actor?.concentration?.dancingLights && (
        <DancingLightsMovement
          key={JSON.stringify([actor.concentration.id, actor.concentration.dancingLights])}
          actor={actor} combat={combat} positions={actor.concentration.dancingLights} disabled={Boolean(disabled || bonusUsed)}
          onMove={(zoneIds) => onAction({ kind: "move-dancing-lights", turnId: turn.id, zoneIds })}
        />
      )}
      {category === "Defense & movement" && actor?.conditions.includes("prone") && (
        <button className="ghost-button" type="button" disabled={disabled || movement < standUpCost(combat, actor)}
          onClick={() => onAction({ kind: "stand", turnId: turn.id })}>
          Stand up ({standUpCost(combat, actor)} ft of movement)
        </button>
      )}
      {category === "Attacks" && heldTarget && (
        <button className="ghost-button" type="button" disabled={disabled}
          onClick={() => onAction({ kind: "release-grapple", turnId: turn.id, targetId: heldTarget.id })}>
          Release {heldTarget.name}
        </button>
      )}
      {category === "Defense & movement" && monsterGrapple && (
        <div className="combat-action-buttons">
          <span className="small">Escape grapple · uses an action</span>
          <button className="ghost-button" type="button" disabled={disabled || !actionAvailable}
            onClick={() => onAction({ kind: "escape-grapple", turnId: turn.id, skill: "athletics", useGuidance })}>
            Roll Athletics
          </button>
          <button className="ghost-button" type="button" disabled={disabled || !actionAvailable}
            onClick={() => onAction({ kind: "escape-grapple", turnId: turn.id, skill: "acrobatics", useGuidance })}>
            Roll Acrobatics
          </button>
        </div>
      )}
      {category === "Defense & movement" && <div className="combat-action-buttons">
        <button className="ghost-button" type="button" disabled={disabled || !actionAvailable || !canHide}
           onClick={() => onAction({ kind: "hide", turnId: turn.id, useGuidance })}>
          Hide (action)
        </button>
        {cunningAction && (
          <button className="ghost-button" type="button" disabled={disabled || bonusUsed || !canHide}
             onClick={() => onAction({ kind: "hide", turnId: turn.id, bonus: true, useGuidance })}>
            Hide (Cunning Action)
          </button>
        )}
        {!canHide && <span className="muted small">Hide where an enemy can’t see you.</span>}
      </div>}
      {category === "Support & items" && supplies.healingPotions > 0 && (
        <button className="ghost-button" type="button" title="Drink a healing potion to regain 2d4 + 2 HP." disabled={disabled || !actionAvailable || !injured} onClick={() => onAction({ kind: "drink-potion", turnId: turn.id })}>
          Drink potion (action)
        </button>
      )}
      {category === "Class abilities" && <>
      {!["fighter", "paladin", "barbarian", "bard"].includes(character.className) && (
        <p className="muted small">{cunningAction ? "Cunning Action is under Defense & movement." : "No class actions available here."}</p>
      )}
      {character.className === "fighter" && character.level >= 2 && (
        <button className="ghost-button" type="button" title="Gain one additional action this turn." disabled={disabled || turn.actionSurged || surgeRemaining === 0}
          onClick={() => onAction({ kind: "action-surge", turnId: turn.id })}>
          {turn.actionSurged ? "Action Surge used this turn" : `Action Surge (${surgeRemaining} left)`}
        </button>
      )}
      {character.className === "paladin" && actor && (
        <div title="Spend points from your Lay on Hands pool to restore HP to a nearby ally or yourself."><LayOnHandsControls targets={layOnHandsTargets(combat, actor)} remaining={layOnHandsRemaining(character)}
          disabled={disabled || !actionAvailable}
          onHeal={(targetId, points) => onAction({ kind: "lay-on-hands", turnId: turn.id, targetId, points })} /></div>
      )}
      {character.className === "fighter" && (
        <button className="ghost-button" type="button" title="Regain 1d10 plus your fighter level in HP." disabled={disabled || bonusUsed || !injured || supplies.secondWindSpent} onClick={() => onAction({ kind: "second-wind", turnId: turn.id })}>
          {supplies.secondWindSpent ? "Second Wind (rest to restore)" : "Second Wind (bonus action)"}
        </button>
      )}
      {character.className === "barbarian" && (
        <button className="ghost-button" type="button" title="While raging, Strength melee attacks deal extra damage and you resist bludgeoning, piercing, and slashing. You cannot cast or concentrate on spells." disabled={disabled || bonusUsed || (!actor?.rage && rageRemaining === 0)}
          onClick={() => onAction({ kind: actor?.rage ? "end-rage" : "rage", turnId: turn.id })}>
          {actor?.rage ? "End Rage (bonus action)" : `Rage (bonus action · ${Number.isFinite(rageRemaining) ? rageRemaining : "unlimited"} left)`}
        </button>
      )}
      {character.className === "bard" && (
        <div className="combat-action-fields">
          <label className="field">
            <span>Bardic Inspiration · d{inspirationDie(character.level)} · {bardUses} left</span>
            <select value={bardTarget?.id ?? ""} disabled={disabled || bonusUsed || !bardUses || !bardTargets.length}
              onChange={(event) => setInspirationTarget(event.target.value)}>
              <option value="">{bardTargets.length ? "Choose an ally" : "No eligible allies"}</option>
              {bardTargets.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
            </select>
          </label>
          <button className="ghost-button" type="button" title="Give an ally a die they can add to a supported attack, check, or saving throw." disabled={disabled || bonusUsed || !bardUses || !bardTarget}
            onClick={() => bardTarget && onAction({ kind: "inspire", turnId: turn.id, targetId: bardTarget.id })}>
            Inspire (bonus action)
          </button>
        </div>
      )}
      </>}
      {category === "Defense & movement" && zone && (
        <div className="combat-movement">
          <p className="muted small">{zone.name} · {movement} ft of movement left</p>
          <label className="field">
            <span>Move along a path</span>
            <select value={path?.zoneId ?? ""} disabled={disabled} onChange={(event) => setDestination(event.target.value)}>
              <option value="">Choose a destination</option>
              {destinations.map((option) => (
                 <option key={option.zoneId} value={option.zoneId} disabled={option.moveCost > option.movement}>
                  {option.name} · {option.feet} ft{option.moveCost > option.feet ? ` (${option.moveCost} ft movement)` : ""}
                    {option.climb ? " · climb" : ""}
                    {option.swim ? " · swim" : ""}
                   {option.moveCost > option.movement ? " (too far)" : ""}
                </option>
              ))}
            </select>
          </label>
          <div className="combat-action-buttons">
            <button className="ghost-button" type="button" disabled={disabled || !path}
              onClick={() => path && moveTo(path.zoneId)}>Move</button>
            <button className="ghost-button" type="button" disabled={disabled || !actionAvailable} onClick={() => onAction({ kind: "dash", turnId: turn.id })}>
              Dash (action)
            </button>
            <button
              className="ghost-button"
              type="button"
              disabled={disabled || !actionAvailable}
              onClick={() => onAction({ kind: "disengage", turnId: turn.id })}
            >
              Disengage (action)
            </button>
            {(cunningAction || expeditiousDash) && (
              <button className="ghost-button" type="button" disabled={disabled || bonusUsed}
                onClick={() => onAction({ kind: "dash", turnId: turn.id, bonus: true })}>
                Dash ({cunningAction ? "Cunning Action" : "Expeditious Retreat"})
              </button>
            )}
            {cunningAction && (
              <>
                <button className="ghost-button" type="button" disabled={disabled || bonusUsed || turn.disengaged}
                  onClick={() => onAction({ kind: "disengage", turnId: turn.id, bonus: true })}>Disengage (Cunning Action)</button>
              </>
            )}
            {atExit && (
              <button
                className="ghost-button"
                type="button"
                disabled={disabled || movement < retreatCost}
                onClick={() => onAction({
                  kind: "retreat",
                  turnId: turn.id,
                  expectedMovementSpent: turn.movementSpent ?? 0,
                })}
              >
                Retreat ({retreatCost} ft of movement)
              </button>
            )}
          </div>
          {turn.disengaged && <p className="muted small">Disengaged for this turn.</p>}
          {moveThreats.length > 0 && (
            <p className="muted small">Moving will provoke: {moveThreats.map(({ enemy }) => enemy.name).join(", ")}.</p>
          )}
          {retreatThreats.length > 0 && (
            <p className="muted small">Retreating will provoke: {retreatThreats.map(({ enemy }) => enemy.name).join(", ")}.</p>
          )}
        </div>
      )}
      {category === "Spells" && !spells.length && <p className="muted small">No prepared combat spells.</p>}
      {usesTargetForm && <><div className="combat-action-fields">
        <label className="field">
          <span>{category === "Spells" ? "Spell" : "Action"}</span>
           <select disabled={disabled} value={choice} onChange={(event) => chooseAction(event.target.value)}>
             {category === "Attacks" && <>
             <option value="attack">Attack · {weapon.name}</option>
             <option value="shove">Shove · replaces one attack</option>
             <option value="grapple" disabled={Boolean(heldTarget || supplies.equipment?.shield)}>
               Grapple · {heldTarget || supplies.equipment?.shield ? "requires a free hand" : "replaces one attack"}
             </option>
             </>}
             {category === "Support & items" && <>
             <option value="help">Help · give an ally advantage</option>
             {(allies.length > 0 || stabilize) && <option value="stabilize">Stabilize · Wisdom (Medicine) DC 10</option>}
             </>}
             {category === "Spells" && spells.map((candidate) => {
               const needsPosition = !combat.layout && (spellUsesZones(candidate) || candidate.key === "light");
               const needsWeapon = candidate.key === "shillelagh" && !shillelaghWeapon(character);
               return (
                 <option key={candidate.key} value={candidate.key} disabled={Boolean(actor?.rage || needsPosition || needsWeapon)}>
                   {candidate.name} · {needsWeapon ? "equip a club or quarterstaff" : needsPosition ? "requires positioned combat" : candidate.castingTime}
                 </option>
               );
             })}
          </select>
        </label>
        {spell && <p className="small" aria-live="polite">{spell.description}</p>}
        {choice === "attack" && canBeReckless && !turn.weaponAttacks && (
          <label>
            <input type="checkbox" checked={reckless} disabled={disabled || !budget.ok}
              onChange={(event) => setReckless(event.target.checked)} />
            {" "}Reckless Attack (advantage on this attack; incoming attacks have advantage until your next turn)
          </label>
        )}
         {areaSpell && (
          <label className="field">
              <span>{placingIllusion ? "Illusion zone" : placingLights ? "First light zone"
                : areaSpell.teleport ? "Destination zone" : areaSpell.directionalArea ? "Aim zone" : "Center zone"}</span>
             <select disabled={disabled || !origins.length} value={origin?.id ?? ""} onChange={(event) => {
               setSelectionId(event.target.value);
               setGroupSelections([]);
             }} required>
               <option value="">{origins.length ? "Choose a zone" : "No reachable zones"}</option>
               {origins.map(({ id, name, distance }) => <option key={id} value={id}>
                 {areaSpell.directionalArea && distance === 0 ? `Only this zone · ${name}` : `${name} · ${distance} ft`}
               </option>)}
            </select>
          </label>
           )}
           {placingIllusion && (
             <>
               <label className="field">
                 <span>Illusion type</span>
                 <select disabled={disabled} value={illusionKind} onChange={(event) =>
                   setIllusionKind(event.target.value === "sound" ? "sound" : "image")}>
                   <option value="image">Small object image</option>
                   <option value="sound">Sound</option>
                 </select>
               </label>
               <label className="field">
                 <span>Illusion description</span>
                 <input disabled={disabled} value={illusionDescription} maxLength={120} required
                   onChange={(event) => setIllusionDescription(event.target.value)} />
               </label>
             </>
           )}
           {placingLights && origin && Array.from({ length: 3 }, (_, index) => (
             <label className="field" key={index}>
               <span>Light {index + 2} zone (optional)</span>
               <select value={groupSelections[index] ?? ""} disabled={disabled} onChange={(event) => {
                 const zoneId = event.target.value;
                 setGroupSelections((current) => Array.from({ length: 3 }, (_, position) =>
                   position === index ? zoneId : current[position] ?? ""));
               }}>
                 <option value="">No light</option>
                 {origins.map(({ id, name }) => <option key={id} value={id}
                   disabled={id === origin.id || (groupSelections.includes(id) && groupSelections[index] !== id)}>{name}</option>)}
               </select>
             </label>
           ))}
          {groupSpell && (!areaSpell || origin) ? (
           Array.from({ length: groupCount }, (_, index) => (
             <label className="field" key={index}>
                <span>{groupSpell.group?.kind === "darts" ? `Dart ${index + 1} target` : groupSpell.group?.kind === "rays"
                  ? `Attack ${index + 1} target` : chain ? (index === 0 ? "First target" : `Jump ${index} target (optional)`)
                  : `Target ${index + 1}${index > 0 ? " (optional)" : ""}`}</span>
                <select disabled={disabled || !(chain && index > 0 ? jumpOptions : targetOptions).length} value={groupSelections[index] ?? ""} onChange={(event) => {
                  const value = event.target.value;
                  setGroupSelections((previous) => Array.from({ length: groupCount }, (_, position) =>
                    position === index ? value : chain && index === 0 ? "" : previous[position] ?? ""));
                }}>
                  <option value="">{chain && index > 0 && !chainPrimary ? "Choose the first target" : "Choose a target"}</option>
                  {(chain && index > 0 ? jumpOptions : targetOptions).map(({ candidate, distance, inRange }) => (
                   <option key={candidate.id} value={candidate.id} disabled={!inRange}>
                      {enemyLabels.get(candidate.id) ?? candidate.name}{candidate.id === character.id ? " (self)" : ""} · {targetHealth(candidate)}
                     {distance !== null && Number.isFinite(distance) ? ` · ${distance} ft` : ""}
                     {!inRange ? " (out of range)" : ""}
                   </option>
                 ))}
               </select>
             </label>
           ))
          ) : !areaSpell && (
          <label className="field">
            <span>Target</span>
            <select disabled={disabled || !targets.length} value={target?.id ?? ""} onChange={(event) => {
              setSelectionId(event.target.value);
              setPushZone("");
            }} required>
              <option value="">{targets.length ? "Choose a target" : "No eligible targets"}</option>
              {targetOptions.map(({ candidate, distance, inRange }) => (
                <option key={candidate.id} value={candidate.id} disabled={!inRange}>
                     {spell?.key === "produce_flame" && candidate.id === character.id ? "Hold flame (self)"
                        : `${enemyLabels.get(candidate.id) ?? candidate.name}${candidate.id === character.id ? " (self)" : candidate.kind === "pc" ? " (ally)" : ""} · ${targetHealth(candidate)}`}
                  {distance !== null && Number.isFinite(distance) ? ` · ${distance} ft` : ""}
                  {!inRange ? " (out of range)" : ""}
                </option>
              ))}
            </select>
          </label>
        )}
        {pushOptions.length > 0 && (
          <label className="field">
            <span>Shove outcome on success</span>
            <select value={pushDestination ?? ""} disabled={disabled} onChange={(event) => setPushZone(event.target.value)}>
              <option value="">Knock prone</option>
              {pushOptions.map(({ zoneId, name }) => <option key={zoneId} value={zoneId}>Push to {name}</option>)}
            </select>
          </label>
        )}
         {spell && spell.level > 0 && (
          <label className="field">
            <span>Spell slot</span>
             <select disabled={disabled || noSlot} value={slotLevel ?? ""} onChange={(event) => {
               const level = Number(event.target.value);
               setChosenSlot(level);
               if (groupSpell) setGroupSelections((previous) => previous.slice(0, spellTargetCount(groupSpell, character.level, level)));
             }}>
              {noSlot && <option value="">No remaining slots</option>}
              {slots.map((level) => (
                <option key={level} value={level}>Level {level} ({remainingSlots(character, level)} left)</option>
              ))}
            </select>
          </label>
         )}
         {areaSpell?.teleport?.companion && (
           <label className="field">
             <span>Companion (optional)</span>
             <select disabled={disabled || !companions.length} value={companion?.id ?? ""}
               onChange={(event) => setCompanionId(event.target.value)}>
               <option value="">Travel alone</option>
               {companions.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
             </select>
           </label>
         )}
         {groupSpell?.group?.kind === "darts" && groupSelections[0] && (
           <button className="ghost-button" type="button" disabled={disabled}
             onClick={() => setGroupSelections(Array<string>(groupCount).fill(groupSelections[0]))}>
             Focus all darts on the first target
           </button>
         )}
         {groupSpell?.key === "blindness_deafness" && (
           <label className="field">
             <span>Apply condition</span>
             <select value={condition} disabled={disabled} onChange={(event) => setCondition(event.target.value === "deafened" ? "deafened" : "blinded")}>
               <option value="blinded">Blinded</option>
               <option value="deafened">Deafened</option>
             </select>
           </label>
         )}
         {restoreCondition && (
           <label className="field">
             <span>Condition to remove</span>
             <select value={restoreCondition} disabled={disabled} onChange={(event) =>
               setChosenRestoration(restoreChoices.find((status) => status === event.target.value))}>
               {restoreChoices.map((status) => <option key={status} value={status}>{status}</option>)}
             </select>
           </label>
         )}
         {energyType && (
           <label className="field">
             <span>Resist damage type</span>
             <select value={energyType} disabled={disabled} onChange={(event) =>
               setChosenEnergyType(EnergyDamageTypeSchema.parse(event.target.value))}>
               {EnergyDamageTypeSchema.options.map((type) => <option key={type} value={type}>{type}</option>)}
             </select>
           </label>
         )}
         {upcastDamageType && (
           <label className="field">
             <span>Extra damage dice</span>
             <select disabled={disabled} value={upcastDamageType} onChange={(event) =>
               setChosenDamageType(damageTypes.find((type) => type === event.target.value))}>
               {damageTypes.map((type) => <option key={type} value={type}>{type}</option>)}
             </select>
           </label>
         )}
      </div>
       {origin && areaSpell && !areaSpell.teleport && !placingLights && !placingIllusion && (
        <p className="small" aria-live="polite">
           <strong>{areaSpell.directionalArea
             ? `${areaSpell.directionalArea.length} ft ${areaSpell.directionalArea.shape}:`
             : `${areaSpell.areaRadiusFeet} ft radius:`}</strong>{" "}
           {groupSpell ? "Choose the creatures to heal." : areaTargets.length
            ? areaTargets.map(({ name, id, kind }) => `${name}${id === character.id ? " (self)" : kind === "pc" ? " (ally)" : ""}`).join(", ")
            : "No creatures in the area."}
        </p>
      )}
       {!budget.ok && <p className="muted small">{budget.error}</p>}
        {groupError && <p className="muted small" aria-live="polite">{groupError}</p>}
        {lightsError && <p className="muted small" aria-live="polite">{lightsError}</p>}
      {handsBlocked && <p className="muted small">Release your grapple to attack with {weapon.name}.</p>}
       {dice && <p className="roll-preview small" id={dicePreviewId}><strong>Dice:</strong> {dice}</p>}
       </>}
       <div className="decision-actions combat-action-buttons">
         {usesTargetForm && <button className="primary-button" type="submit" aria-describedby={dice ? dicePreviewId : undefined}
             disabled={disabled || !budget.ok || (groupSpell ? !groupReady : !target && !origin) || Boolean(lightsError) ||
               (placingIllusion && !illusionDescription.trim()) || noSlot || handsBlocked || Boolean(spell && actor?.rage)}>
           {(dice?.includes("d20") || shove || grapple) && <DieIcon sides={20} className="roll-die-icon" />}
           {stabilize ? "Roll Medicine check" : shove ? "Roll shove" : grapple ? "Roll grapple" : help ? "Help"
             : spell ? spell.resolution === "attack" && !spell.group && !holdingFlame ? "Roll spell attack" : "Cast spell" : "Roll attack"}
         </button>}
        <button className="ghost-button" type="button" disabled={disabled} onClick={() => onAction({ kind: "end-turn", turnId: turn.id })}>
          End turn
        </button>
      </div>
    </form>
  );
}

function DancingLightsMovement({ actor, combat, positions, disabled, onMove }: {
  actor: Combatant;
  combat: CombatState;
  positions: string[];
  disabled: boolean;
  onMove: (zoneIds: string[]) => void;
}) {
  const [destinations, setDestinations] = useState(positions);
  const blocker = dancingLightsBlocker(combat, actor, destinations, positions);
  const stationary = positions.every((zoneId, index) => zoneId === destinations[index]);
  return (
    <details>
      <summary>Move Dancing Lights</summary>
      {destinations.map((zoneId, index) => (
        <label className="field" key={index}>
          <span>Light {index + 1} destination</span>
          <select disabled={disabled} value={zoneId} onChange={(event) => {
            const destination = event.target.value;
            setDestinations((current) => current.map((id, position) => index === position ? destination : id));
          }}>
            {combat.layout?.zones.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
          </select>
        </label>
      ))}
      {blocker && <p className="muted small">{blocker}</p>}
      <button className="ghost-button" type="button" disabled={disabled || stationary || Boolean(blocker)} onClick={() => onMove(destinations)}>
        Move lights (bonus action)
      </button>
    </details>
  );
}
