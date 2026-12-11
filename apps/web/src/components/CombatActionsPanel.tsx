import { useId, useRef, useState, type FormEvent } from "react";
import { ABILITY_LABELS, characterSupplies, type Character, type CombatActionInput, type CombatState } from "@dnd/shared";
import {
  actionSurgeRemaining,
  characterSpells,
  characterWeapon,
  combatActionTargets,
  combatSpellSlotLevels,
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
  spellAttackBonus,
  spellcastingModifier,
  spellDamageExpression,
  spellHealingExpression,
  spellRangeFeet,
  spendCombatAction,
  spendWeaponAttack,
  stabilizationTargets,
  standUpCost,
  supportsCombatSpell,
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
  const damage = spellDamageExpression(spell, character.level, slotLevel);
  if (spell.resolution === "attack") {
    const onHit = damage ? ` · ${damage} damage on hit` : "";
    return `d20${formatModifier(spellAttackBonus(character) ?? 0)} to hit${onHit}`;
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
  const [chosenSlot, setChosenSlot] = useState(0);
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
  const areaSpell = spell?.areaRadiusFeet ? spell : undefined;
  const origins = actor && areaSpell ? spellAreaOrigins(combat, actor, areaSpell) : [];
  const origin = origins.find(({ id }) => id === selectionId);
  const areaTargets = origin && areaSpell ? spellAreaTargets(combat, origin.id, areaSpell) : [];
  const budget = choice === "attack" || shove || grapple ? spendWeaponAttack(turn, character) : spendCombatAction(turn, spell);
  const actionAvailable = spendCombatAction(turn).ok;
  const targets = stabilize ? allies : (shove || grapple) && actor ? maneuverTargets(combat, actor, character, shove ? "shove" : "grapple")
    : help && actor ? nearbyEnemies(combat, actor) : combatActionTargets(combat, spell);
  const weapon = characterWeapon(character);
  const heldTarget = actor && combat.combatants.find(({ grapple }) => grapple?.sourceId === actor.id);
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
    return { candidate, distance, inRange: distance === null || (range !== null && distance <= range) };
  });
  const target = targetOptions.find(({ candidate, inRange }) => inRange && candidate.id === (selfSpell ? actor?.id : selectionId))?.candidate;
  const pushOptions = shove && actor && target ? shoveDestinations(combat, actor, target) : [];
  const pushDestination = pushOptions.find(({ zoneId }) => zoneId === pushZone)?.zoneId;
  const destinations = actor ? encounterDestinations(combat, actor) : [];
  const movement = actor ? remainingMovement(combat, actor) : 0;
  const retreatCost = actor ? retreatMovementCost(actor) : 0;
  const path = destinations.find(({ zoneId, moveCost }) => zoneId === destination && moveCost <= movement);
  const zone = combat.layout?.zones.find(({ id }) => id === actor?.zoneId);
  const atExit = actor ? isEncounterExit(combat, actor) : false;
  const moveThreats = actor && path ? opportunityAttackers(combat, actor, path.zoneId) : [];
  const retreatThreats = actor && atExit ? opportunityAttackers(combat, actor, null) : [];
  const slots = spell ? combatSpellSlotLevels(character, spell) : [];
  const slotLevel = slots.includes(chosenSlot) ? chosenSlot : slots[0];
  const noSlot = Boolean(spell && spell.level > 0 && slotLevel === undefined);
  const dice = noSlot || help ? null : shove || grapple ? "Athletics vs. target Athletics or Acrobatics"
    : actionDice(character, weapon, spell, slotLevel ?? 0, Boolean(actor?.rage), stabilize);

  const chooseAction = (action: string, targetId = "") => {
    setChoice(action);
    setSelectionId(targetId);
    setChosenSlot(0);
    setPushZone("");
  };

  const moveTo = (zoneId: string) => {
    setDestination("");
    onAction({ kind: "move", turnId: turn.id, zoneId, expectedMovementSpent: turn.movementSpent ?? 0 });
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (disabled || !budget.ok || noSlot || handsBlocked || (spell && actor?.rage)) return;
    if (areaSpell && origin) {
      onAction({ kind: "area-spell", turnId: turn.id, spell: areaSpell.key, zoneId: origin.id, slotLevel });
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
      ? { kind: "spell", turnId: turn.id, spell: spell.key, targetId: target.id, slotLevel }
      : { kind: "attack", turnId: turn.id, targetId: target.id, reckless: reckless && canBeReckless && !turn.weaponAttacks });
  };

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
                <option key={option.zoneId} value={option.zoneId} disabled={option.moveCost > movement}>
                  {option.name} · {option.feet} ft{option.moveCost > option.feet ? ` (${option.moveCost} ft movement)` : ""}
                  {option.moveCost > movement ? " (too far)" : ""}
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
              <option key={candidate.key} value={candidate.key} disabled={Boolean(actor?.rage || (candidate.areaRadiusFeet && !combat.layout))}>
                {candidate.name} · {candidate.areaRadiusFeet && !combat.layout ? "requires positioned combat" : candidate.castingTime}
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
        {areaSpell ? (
          <label className="field">
            <span>Center zone</span>
            <select disabled={disabled || !origins.length} value={origin?.id ?? ""} onChange={(event) => setSelectionId(event.target.value)} required>
              <option value="">{origins.length ? "Choose a center" : "No reachable centers"}</option>
              {origins.map(({ id, name, distance }) => <option key={id} value={id}>{name} · {distance} ft</option>)}
            </select>
          </label>
        ) : (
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
            <select disabled={disabled || noSlot} value={slotLevel ?? ""} onChange={(event) => setChosenSlot(Number(event.target.value))}>
              {noSlot && <option value="">No remaining slots</option>}
              {slots.map((level) => (
                <option key={level} value={level}>Level {level} ({remainingSlots(character, level)} left)</option>
              ))}
            </select>
          </label>
        )}
      </div>
      {origin && areaSpell && (
        <p className="small" aria-live="polite">
          <strong>{areaSpell.areaRadiusFeet} ft radius:</strong>{" "}
          {areaTargets.length
            ? areaTargets.map(({ name, id, kind }) => `${name}${id === character.id ? " (self)" : kind === "pc" ? " (ally)" : ""}`).join(", ")
            : "No creatures in the area."}
        </p>
      )}
      {!budget.ok && <p className="muted small">{budget.error}</p>}
      {handsBlocked && <p className="muted small">Release your grapple to attack with {weapon.name}.</p>}
      {dice && <p className="roll-preview small" id={dicePreviewId}><strong>Dice:</strong> {dice}</p>}
      <div className="decision-actions combat-action-buttons">
        <button className="primary-button" type="submit" aria-describedby={dice ? dicePreviewId : undefined}
          disabled={disabled || !budget.ok || (!target && !origin) || noSlot || handsBlocked || Boolean(spell && actor?.rage)}>
          {stabilize ? "Roll Medicine check" : shove ? "Roll shove" : grapple ? "Roll grapple" : help ? "Help" : spell ? "Cast spell" : "Roll attack"}
        </button>
        <button className="ghost-button" type="button" disabled={disabled} onClick={() => onAction({ kind: "end-turn", turnId: turn.id })}>
          End turn
        </button>
      </div>
    </form>
  );
}
