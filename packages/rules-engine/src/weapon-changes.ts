import { characterSupplies, gearQuantity, type Character, type CombatActionInput, type Combatant, type CombatState, type Equipment } from "@dnd/shared";
import { canDualWield, canUseMartialArts, gearName, hasPactBlade, pactWeaponOptions, throwableWeapon, weaponFitsShield, weaponForEquipment } from "./character";
import { canTakeCombatAction, combatTurn, currentCombatant, pendingCombatReaction, spendBonusAction, spendCombatAction } from "./combat";
import { isThief } from "./martial";
import { controlAllows } from "./combat-control";
import { antimagicAt, mountedSteed } from "./encounter-layout";
import { pactWeaponWithinReach } from "./pact-weapon";

type Change = Extract<CombatActionInput, { kind: "change-weapon" }>;
type Weapon = NonNullable<Equipment["weapon"]>;

function thrownCopies(actor: Combatant, gear: Equipment, key: Weapon) {
  return (actor.thrownStowed?.[key] ?? 0) + (gear.weapon === key ? actor.thrownMain ?? 0 : 0)
    + Number(gear.offhand === key && !!actor.thrownOffhand);
}

/** A thrown copy remains on the battlefield when its slot is reused. */
export function changeCombatWeapon(state: CombatState, hero: Character, hand: Change["hand"], item: Change["item"], fastHands = false) {
  const actor = currentCombatant(state);
  const turn = combatTurn(state);
  const supplies = characterSupplies(hero);
  const gear = supplies.equipment;
  const fail = (error: string) => ({ ok: false as const, error });
  if (!state.active || !actor || actor.id !== hero.id || !canTakeCombatAction(actor) || actor.wildShape ||
      !controlAllows(state, fastHands ? "bonus-action" : "change-weapon") || !gear?.startingKit) return fail("You cannot change weapons now.");
  if (turn.pendingAttack || pendingCombatReaction(state) || actor.readiedAttack || turn.flurryStrikes === 1)
    return fail("Finish the pending or readied attack first.");
  if (actor.pactWeapon) return fail("Dismiss your pact weapon before drawing or stowing another weapon.");
  const main = hand === "weapon";
  const old = gear[hand];
  if ((old ?? null) === item) return fail("That hand is already set.");
  if (main && actor.spellConditions?.some(effect => effect.spell === "magic_weapon"))
    return fail("End Magic Weapon before changing the enchanted weapon.");
  if (main && !item && gear.offhand && !actor.thrownOffhand) return fail("Stow your offhand weapon first.");
  const empty = !old || (main ? throwableWeapon(hero, actor)?.remaining === 0 : actor.thrownOffhand);
  if (empty && !item) return fail("That hand is empty.");
  const swap = !empty && !!item;
  if (swap && turn.objectInteractionUsed) return fail("Stowing and drawing requires two interactions. Stow first.");
  const needsAction = swap || !!turn.objectInteractionUsed;
  if (fastHands && (!isThief(hero) || !needsAction)) return fail("Fast Hands requires a Thief making a second interaction.");
  const spendAction = needsAction && !fastHands;
  const spent = fastHands ? spendBonusAction(turn) : spendAction ? spendCombatAction(turn) : { ok: true as const, turn };
  if (!spent.ok) return fail(spent.error);

  const equipment: Equipment = { ...gear, [hand]: item, ...(main && { twoHandedGrip: undefined }),
    ...(main && actor.thrownOffhand && { offhand: null }) };
  const character = { ...hero, supplies: { ...supplies, equipment, revision: supplies.revision + 1 } };
  const reserved = main ? gear.offhand === item && !actor.thrownOffhand : gear.weapon === item;
  if (item && gearQuantity(gear, item) <= thrownCopies(actor, gear, item) + Number(reserved))
    return fail("No spare copy of that weapon is available.");
  if (equipment.offhand && (!equipment.weapon || !canDualWield(character))) return fail("Use two light melee weapons without a shield.");
  const weapon = weaponForEquipment(character, equipment.weapon);
  if (equipment.shield && !weaponFitsShield(character, equipment.weapon)) return fail("Your shield occupies the other hand.");
  const needsTwoHands = weapon.twoHanded && (equipment.weapon !== "lance" || !mountedSteed(state, actor));
  if ((needsTwoHands || equipment.offhand) && state.combatants.some(t => t.grapple?.sourceId === actor.id))
    return fail("Release your grapple first.");
  if (turn.flurryStrikes && !canUseMartialArts(character)) return fail("Finish this turn before equipping a non-monk weapon.");

  const stowed = { ...actor.thrownStowed };
  if (gear.weapon && actor.thrownMain) stowed[gear.weapon] = actor.thrownMain;
  if (gear.offhand && actor.thrownOffhand) stowed[gear.offhand] = (stowed[gear.offhand] ?? 0) + 1;
  const thrownMain = equipment.weapon ? stowed[equipment.weapon] : undefined;
  if (equipment.weapon) delete stowed[equipment.weapon];
  const changed: Combatant = { ...actor, thrownMain, thrownStowed: Object.keys(stowed).length ? stowed : undefined,
    thrownOffhand: undefined, weaponReach: weapon.reach === 10 ? 10 : undefined,
    shillelagh: main ? undefined : actor.shillelagh,
    sacredWeapon: actor.sacredWeapon?.offhand === !main || (actor.sacredWeapon?.offhand && actor.thrownOffhand)
      ? undefined : actor.sacredWeapon };
  const next: CombatState = { ...state, combatants: state.combatants.map(t => t.id === actor.id ? changed : t),
    turn: { ...spent.turn, objectInteractionUsed: true, offhandReady: undefined, flurryReady: undefined,
      martialArtsReady: canUseMartialArts(character) ? turn.martialArtsReady : undefined } };
  const label = [!empty && old && `Stow ${gearName(old)}`, item && `Draw ${gearName(item)}`].filter(Boolean).join(" + ");
  return { ok: true as const, state: next, character, spendAction, label };
}

type PactWeaponChange = { kind: "conjure-pact-weapon"; weapon: Weapon } | { kind: "dismiss-pact-weapon" | "retrieve-pact-weapon" };

export function changePactWeapon(state: CombatState, hero: Character, change: PactWeaponChange) {
  const actor = currentCombatant(state);
  const turn = combatTurn(state);
  const fail = (error: string) => ({ ok: false as const, error });
  if (!state.active || actor?.id !== hero.id || !hasPactBlade(hero) || !canTakeCombatAction(actor) || actor.wildShape ||
    !controlAllows(state, change.kind) || turn.pendingAttack || pendingCombatReaction(state) || actor.readiedAttack) {
    return fail("You cannot change your pact weapon now.");
  }
  const drop = actor.pactWeaponDrop;
  const retrieving = change.kind === "retrieve-pact-weapon";
  if (retrieving && (!drop || !pactWeaponWithinReach(state, actor, drop.zoneId))) {
    return fail("Move within 5 feet of your dropped pact weapon to retrieve it.");
  }
  if (retrieving && drop && antimagicAt(state, drop.zoneId)) return fail("Antimagic Field suppresses the dropped pact weapon.");
  const weapon = change.kind === "conjure-pact-weapon" ? change.weapon : retrieving ? drop?.weapon : undefined;
  const profile = weapon ? weaponForEquipment(hero, weapon) : undefined;
  if (weapon) {
    if (actor.pactWeapon) return fail("Dismiss your current pact weapon first.");
    if (antimagicAt(state, actor.zoneId)) return fail("Antimagic Field prevents using a pact weapon.");
    if (!pactWeaponOptions(hero).includes(weapon)) return fail("Choose a melee weapon that fits your free hands.");
    if (profile?.twoHanded && state.combatants.some(target => target.grapple?.sourceId === actor.id)) {
      return fail("Release your grapple first.");
    }
  } else if (!actor.pactWeapon && !drop) return fail("You do not have a pact weapon to dismiss.");
  const spendAction = change.kind === "conjure-pact-weapon" || (retrieving && Boolean(turn.objectInteractionUsed));
  const spent = spendAction ? spendCombatAction(turn) : { ok: true as const, turn };
  if (!spent.ok) return fail(spent.error);
  const changed: Combatant = { ...actor, pactWeapon: weapon, pactWeaponTwoHanded: undefined, pactWeaponDrop: undefined,
    weaponReach: profile?.reach === 10 || (!actor.pactWeapon && !weapon && actor.weaponReach === 10) ? 10 : undefined };
  const next: CombatState = { ...state,
    turn: retrieving ? { ...spent.turn, objectInteractionUsed: true } : spent.turn,
    combatants: state.combatants.map(candidate => candidate.id === actor.id ? changed : candidate) };
  return { ok: true as const, spendAction, state: next,
    label: retrieving ? `retrieves the pact weapon (${profile!.name})`
      : profile ? `conjures a pact weapon (${profile.name})` : "dismisses their pact weapon" };
}
