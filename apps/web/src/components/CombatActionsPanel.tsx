import { useId, useRef, useState, type FormEvent } from "react";
import { ABILITY_LABELS, EnergyDamageTypeSchema, characterSupplies, type Character, type CombatActionInput, type CombatState, type DamageType, type EnergyDamageType, type RestorableCondition } from "@dnd/shared";
import {
  actionSurgeRemaining,
  areaUpcastDamageTypes,
  characterSpells,
  characterWeapon,
  combatActionTargets,
  combatConditions,
  combatSpellSlotLevels,
  combatTargetBlocker,
  combatTurn,
  currentCombatant,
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
  nearbyEnemies,
  opportunityAttackers,
  parseDice,
  rageDamage,
  remainingMovement,
  remainingSlots,
  retreatMovementCost,
  rageUses,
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
  const actionField = useRef<HTMLSelectElement>(null);
  const dicePreviewId = useId();
  const turn = combatTurn(combat);
  const actor = currentCombatant(combat);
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
  const selfSpell = spell?.range === "self";
  const groupSpell = spell?.group ? spell : undefined;
  const areaSpell = spellUsesZones(spell) ? spell : undefined;
  const origins = actor && areaSpell ? spellAreaOrigins(combat, actor, areaSpell) : [];
  const origin = origins.find(({ id }) => id === selectionId);
  const companions = actor && areaSpell ? spellTeleportCompanions(combat, actor, areaSpell) : [];
  const companion = companions.find(({ id }) => id === companionId);
  const areaTargets = origin && areaSpell ? spellAreaTargets(combat, origin.id, areaSpell) : [];
  const budget = choice === "attack" || shove || grapple ? spendWeaponAttack(turn, character) : spendCombatAction(turn, spell);
  const actionAvailable = spendCombatAction(turn).ok;
  const targets = areaSpell && groupSpell && actor ? areaTargets.filter((candidate) => !combatTargetBlocker(combat, actor, candidate, groupSpell))
    : stabilize ? allies : (shove || grapple) && actor ? maneuverTargets(combat, actor, character, shove ? "shove" : "grapple")
    : help && actor ? nearbyEnemies(combat, actor) : combatActionTargets(combat, spell);
  const weapon = characterWeapon(character);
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
  const targetOptions = targets.map((candidate) => {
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
  const dice = noSlot || help ? null : shove || grapple ? "Athletics vs. target Athletics or Acrobatics"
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
    if (disabled || !budget.ok || noSlot || handsBlocked || (spell && actor?.rage)) return;
    if (groupSpell) {
      if (groupReady) onAction({
        kind: "multi-spell", turnId: turn.id, spell: groupSpell.key, targetIds: groupTargets, slotLevel, zoneId: origin?.id,
        ...(groupSpell.key === "blindness_deafness" && { condition }),
      });
      return;
    }
    if (areaSpell && origin) {
      onAction({ kind: "area-spell", turnId: turn.id, spell: areaSpell.key, zoneId: origin.id, slotLevel, upcastDamageType, companionId: companion?.id });
      return;
    }
    if (!target) return;
    if (shove || grapple || help) {
      onAction(shove ? { kind: "shove", turnId: turn.id, targetId: target.id, zoneId: pushDestination }
        : { kind: grapple ? "grapple" : "help", turnId: turn.id, targetId: target.id });
      return;
    }
    onAction(stabilize
      ? { kind: "stabilize", turnId: turn.id, targetId: target.id }
      : spell
      ? { kind: "spell", turnId: turn.id, spell: spell.key, targetId: target.id, slotLevel, restoreCondition, energyType }
      : { kind: "attack", turnId: turn.id, targetId: target.id, reckless: reckless && canBeReckless && !turn.weaponAttacks });
  };

  const incapacitatingSpell = actor && combatConditions(actor).find((status) => status === "paralyzed" || status === "stunned");
  if (incapacitatingSpell) {
    return (
      <div className="combat-actions">
        <p className="small">You are {incapacitatingSpell} and cannot act.</p>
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
      {actor && (
        <CombatEnemyOptions character={character} combat={combat} actor={actor} enemyLabels={enemyLabels}
          disabled={disabled}
          onChoose={(action, enemyId) => {
            chooseAction(action, enemyId);
            actionField.current?.focus();
          }}
          onMove={moveTo} />
      )}
      <button
        className="ghost-button"
        type="button"
        disabled={disabled || !actionAvailable}
        onClick={() => onAction({ kind: "dodge", turnId: turn.id })}
      >
        Dodge (action)
      </button>
      <button className="ghost-button" type="button" disabled={disabled || !actionAvailable}
        onClick={() => onAction({ kind: "search", turnId: turn.id })}>
        Search (action)
      </button>
      {actor?.conditions.includes("prone") && (
        <button className="ghost-button" type="button" disabled={disabled || movement < standUpCost(combat, actor)}
          onClick={() => onAction({ kind: "stand", turnId: turn.id })}>
          Stand up ({standUpCost(combat, actor)} ft of movement)
        </button>
      )}
      {heldTarget && (
        <button className="ghost-button" type="button" disabled={disabled}
          onClick={() => onAction({ kind: "release-grapple", turnId: turn.id, targetId: heldTarget.id })}>
          Release {heldTarget.name}
        </button>
      )}
      {monsterGrapple && (
        <div className="combat-action-buttons">
          <span className="small">Escape grapple · DC {monsterGrapple.escapeDc} · uses an action</span>
          <button className="ghost-button" type="button" disabled={disabled || !actionAvailable}
            onClick={() => onAction({ kind: "escape-grapple", turnId: turn.id, skill: "athletics" })}>
            Roll Athletics
          </button>
          <button className="ghost-button" type="button" disabled={disabled || !actionAvailable}
            onClick={() => onAction({ kind: "escape-grapple", turnId: turn.id, skill: "acrobatics" })}>
            Roll Acrobatics
          </button>
        </div>
      )}
      <div className="combat-action-buttons">
        <button className="ghost-button" type="button" disabled={disabled || !actionAvailable || !canHide}
          onClick={() => onAction({ kind: "hide", turnId: turn.id })}>
          Hide (action)
        </button>
        {cunningAction && (
          <button className="ghost-button" type="button" disabled={disabled || bonusUsed || !canHide}
            onClick={() => onAction({ kind: "hide", turnId: turn.id, bonus: true })}>
            Hide (Cunning Action)
          </button>
        )}
        {!canHide && <span className="muted small">Hide where an enemy can’t see you.</span>}
      </div>
      {supplies.healingPotions > 0 && (
        <button className="ghost-button" type="button" disabled={disabled || !actionAvailable || !injured} onClick={() => onAction({ kind: "drink-potion", turnId: turn.id })}>
          Drink potion (action)
        </button>
      )}
      {character.className === "fighter" && character.level >= 2 && (
        <button className="ghost-button" type="button" disabled={disabled || turn.actionSurged || surgeRemaining === 0}
          onClick={() => onAction({ kind: "action-surge", turnId: turn.id })}>
          {turn.actionSurged ? "Action Surge used this turn" : `Action Surge (${surgeRemaining} left)`}
        </button>
      )}
      {character.className === "paladin" && actor && (
        <LayOnHandsControls targets={layOnHandsTargets(combat, actor)} remaining={layOnHandsRemaining(character)}
          disabled={disabled || !actionAvailable}
          onHeal={(targetId, points) => onAction({ kind: "lay-on-hands", turnId: turn.id, targetId, points })} />
      )}
      {character.className === "fighter" && (
        <button className="ghost-button" type="button" disabled={disabled || bonusUsed || !injured || supplies.secondWindSpent} onClick={() => onAction({ kind: "second-wind", turnId: turn.id })}>
          {supplies.secondWindSpent ? "Second Wind (rest to restore)" : "Second Wind (bonus action)"}
        </button>
      )}
      {character.className === "barbarian" && (
        <button className="ghost-button" type="button" disabled={disabled || bonusUsed || (!actor?.rage && rageRemaining === 0)}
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
          <button className="ghost-button" type="button" disabled={disabled || bonusUsed || !bardUses || !bardTarget}
            onClick={() => bardTarget && onAction({ kind: "inspire", turnId: turn.id, targetId: bardTarget.id })}>
            Inspire (bonus action)
          </button>
        </div>
      )}
      {zone && (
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
      <div className="combat-action-fields">
        <label className="field">
          <span>Action</span>
          <select ref={actionField} disabled={disabled} value={choice} onChange={(event) => chooseAction(event.target.value)}>
             <option value="attack">Attack · {weapon.name}</option>
             <option value="shove">Shove · replaces one attack</option>
             <option value="grapple" disabled={Boolean(heldTarget || supplies.equipment?.shield)}>
               Grapple · {heldTarget || supplies.equipment?.shield ? "requires a free hand" : "replaces one attack"}
             </option>
             <option value="help">Help · give an ally advantage</option>
            {(allies.length > 0 || stabilize) && <option value="stabilize">Stabilize · Wisdom (Medicine) DC 10</option>}
            {spells.map((candidate) => (
               <option key={candidate.key} value={candidate.key} disabled={Boolean(actor?.rage || (spellUsesZones(candidate) && !combat.layout))}>
                 {candidate.name} · {spellUsesZones(candidate) && !combat.layout ? "requires positioned combat" : candidate.castingTime}
              </option>
            ))}
          </select>
        </label>
        {choice === "attack" && canBeReckless && !turn.weaponAttacks && (
          <label>
            <input type="checkbox" checked={reckless} disabled={disabled || !budget.ok}
              onChange={(event) => setReckless(event.target.checked)} />
            {" "}Reckless Attack (advantage on this attack; incoming attacks have advantage until your next turn)
          </label>
        )}
         {areaSpell && (
          <label className="field">
             <span>{areaSpell.teleport ? "Destination zone" : areaSpell.directionalArea ? "Aim zone" : "Center zone"}</span>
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
                     {enemyLabels.get(candidate.id) ?? candidate.name}{candidate.id === character.id ? " (self)" : ""} · {candidate.hp}/{candidate.maxHp} HP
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
                    {enemyLabels.get(candidate.id) ?? candidate.name}{candidate.id === character.id ? " (self)" : candidate.kind === "pc" ? " (ally)" : ""} · {candidate.hp}/{candidate.maxHp} HP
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
       {origin && areaSpell && !areaSpell.teleport && (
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
      {handsBlocked && <p className="muted small">Release your grapple to attack with {weapon.name}.</p>}
      {dice && <p className="roll-preview small" id={dicePreviewId}><strong>Dice:</strong> {dice}</p>}
      <div className="decision-actions combat-action-buttons">
        <button className="primary-button" type="submit" aria-describedby={dice ? dicePreviewId : undefined}
            disabled={disabled || !budget.ok || (groupSpell ? !groupReady : !target && !origin) || noSlot || handsBlocked || Boolean(spell && actor?.rage)}>
          {stabilize ? "Roll Medicine check" : shove ? "Roll shove" : grapple ? "Roll grapple" : help ? "Help" : spell ? "Cast spell" : "Roll attack"}
        </button>
        <button className="ghost-button" type="button" disabled={disabled} onClick={() => onAction({ kind: "end-turn", turnId: turn.id })}>
          End turn
        </button>
      </div>
    </form>
  );
}
