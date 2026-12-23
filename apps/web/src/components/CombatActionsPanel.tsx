import { useCallback, useEffect, useId, useMemo, useState, type FormEvent, type ReactNode } from "react";
import ControlSpellFields from "./ControlSpellFields";
import SummonCombatPanel from "./SummonCombatPanel";
import type { ControlCast } from "@dnd/shared";
import { ABILITY_LABELS, ENCOUNTER_TASK_LABELS, THIEVES_TOOLS, EnergyDamageTypeSchema, MetamagicSchema, characterSupplies, combatantReadiness, type Character, type CombatActionInput, type Combatant, type CombatState, type DamageType, type EnergyDamageType, type Metamagic, type RestorableCondition } from "@dnd/shared";
import {
   actionSurgeRemaining,
   wildShapeStats,
   beastMultiattackForm,
   beastMultiattackStrike,
  activeSpiritualWeapon,
  bonusHideFeature,
  areaUpcastDamageTypes,
  canUseMartialArts,
  canUseMetamagic,
  readyMetamagicSpell,
  metamagicCost,
  hasRepellingBlast,
   hasPactBlade,
   familiarSenseTargets, gazeTouchTargets, hasGazeOfTwoMinds, linkedGazeTarget,
  pactWeaponOptions,
  hordeBreakerTargets,
  changePactWeapon,
  hasThiefOfFiveFates,
  atWillInvocationSpells,
  carefulSpellLimit,
  canLocateCombatant,
  metamagicSpell,
  METAMAGIC,
  canSeeCombatant,
  canRageThroughSurprise,
  relentlessRageDC,
  channelDivinityRemaining,
  channelDivinityUses,
  characterSpells,
  characterWeapon,
  changeCombatWeapon,
  isThief, canSupremeSneak, effectiveSpeed,
  gearName,
  isGearWeapon,
  isLightMeleeWeapon,
  shillelaghWeapon,
  combatActionTargets,
  combatConditions,
  stillnessOptions, isOpenHand, isDevotion,
  isBerserker, intimidationTargets, spendFrenzyAttack, spendWildShapePounce,
  combatSpellSlotLevels,
  combatTargetBlocker,
  combatTurn,
  currentCombatant,
  needsControlChoice,
  requiredControlAction,
  dancingLightsBlocker,
  destroyUndeadThreshold,
  encounterDestinations,
  meleeApproach,
  encounterEffectDistance,
  weaponDistanceLimit,
  submerged, underwaterDisadvantage,
  EMPTY_BODY_KI_COST,
  formatModifier,
  hidingObservers,
  isEncounterExit,
  isCombatTarget,
  isDying,
  isConcentratingOn,
  inspirationDie,
  inspirationTargets,
  inspirationUses,
  kiRemaining,
  layOnHandsRemaining,
  layOnHandsTargets,
  layOnHandsCures,
  cleansingTouchOptions, cleansingTouchRemaining, SPELLS,
  divineSenseRemaining,
  maneuverTargets,
  minorIllusionOptions,
  moonbeamDestinations,
  mysticArcanumStatus,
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
  sorceryPointLimit,
  spellAreaOrigins,
  sculptSpellLimit,
  mountedSteed,
  canSwallow,
  swallowedBy,
  sculptSpellTargets,
  spellAreaTargets,
  canDualWield,
  throwableWeapon,
  netTargets,
  hasLifeDomain,
  hasFreedomOfMovement,
  spellAreaZoneIds,
  hasVerbalComponent,
  canCastInForm,
  isSilenced,
  spellUsesZones,
  spellAreaDamageExpressions,
  spellAttackBonus,
  spellChainSecondaryTargets,
  spellTeleportCompanions,
  spellcastingModifier,
  spellDamageExpression,
  spellHealingExpression,
  spellRangeFeet,
  spellSaveDC,
  spellTemporaryHpExpression,
  spellTargetCount,
  spendCombatAction,
  spendBonusAction,
  spendHasteAction,
  huntersMarkTargets,
  hasTimedCombatEffect,
  spendWeaponAttack,
  spendVolleyShot, spendWhirlwindStrike, hunterMultiattack,
  ammunitionStatus,
  stabilizationTargets,
  taskInTime,
  potionRecipients,
  standUp,
  standUpCost,
  supportsCombatSpell,
  validateSpellGroupTargets,
  touchSpellFamiliars,
  partySide,
  automaticallyFailsCombatSave,
  weaponAttacksPerAction,
  type Spell,
  validAreaPlacement, validWallZones, wallHeatChoices,
} from "@dnd/rules-engine";
import CombatEnemyOptions, { combatEnemyLabels } from "./CombatEnemyOptions";
import LayOnHandsControls from "./LayOnHandsControls";
import FlexibleCastingControls from "./FlexibleCastingControls";
import BreathWeaponControl from "./BreathWeaponControl";
import DieIcon from "./DieIcon";
import RuleHelp, { SpellHelp } from "./RuleHelp";
import { classAbilityHelp } from "../class-ability-help";
import WildShapeControls from "./WildShapeControls";
import HealingAllocationControl from "./HealingAllocationControl";
import TeamworkControls from "./TeamworkControls";
import { DispelAreaControl, RevivifyControl, SpiritualWeaponControl } from "./SpecialCombatSpells";
import SustainedSpellControl from "./SustainedSpellControl";
import DefensiveMagicControl from "./DefensiveMagicControl";
import BattlefieldMagicControl from "./BattlefieldMagicControl";
import FormSpellControl from "./FormSpellControl";
import WishControl from "./WishControl";
import { formSpells } from "@dnd/rules-engine";
import { activeArcaneHand } from "@dnd/rules-engine";
import { defensiveCastConfirmation } from "@dnd/rules-engine";
import { ReadiedSpellKeySchema, readyTriggerDescription, SustainedSpellKeySchema, versatileDamage } from "@dnd/shared";
import CombatPartyStatus from "./CombatPartyStatus";
import ActionIcon, { spellSymbol, weaponSymbol, type ActionSymbol } from "./ActionIcon";
import { ownedHealingPotions, remainingKitUses } from "@dnd/shared";

const categories = ["Attacks", "Spells", "Defense & movement", "Bonus actions", "Class abilities", "Heal & aid"] as const;
const quickCategories = categories.slice(0, 3);

function isAidSpell(spell: Spell) {
  return ["heal", "restore", "stabilize"].includes(spell.resolution) ||
    ["aid", "bless", "shield_of_faith", "sanctuary", "beacon_of_hope", "greater_restoration",
      "heroism", "warding_bond", "death_ward", "guidance", "resistance"].includes(spell.key);
}

export interface CombatTargetPreview {
  combat: CombatState;
  zoneIds: string[];
  kind: "creature" | "area" | "move";
  targetIds?: string[];
  areaIds?: string[];
  selectedId?: string;
  firstTarget?: boolean;
  planning?: boolean;
  moveCosts?: Map<string, number>;
  choose: (id: string) => void;
}

function targetHealth(target: Combatant) {
  return target.kind === "monster" ? combatantReadiness(target) : `${target.hp}/${target.maxHp} HP`;
}

function actionStatus(action: string | null | undefined, attacksLeft: number) {
  if (attacksLeft > 0) return `${attacksLeft} ${attacksLeft === 1 ? "attack" : "attacks"} left`;
  return action ? "Spent" : "Available";
}

function DescribedAction({ children, description, helpName, disabled, onClick }: {
  children: ReactNode;
  description: string;
  helpName?: string;
  disabled?: boolean;
  onClick: () => void;
}) {
  const descriptionId = useId();
  return (
    <div className="combat-action-detail">
      <div className="rule-help-row">
        <button className="ghost-button" type="button" aria-describedby={descriptionId} disabled={disabled} onClick={onClick}>
          {children}
        </button>
        {helpName && <RuleHelp name={helpName} description={description} descriptionId={descriptionId} />}
      </div>
      {!helpName && <p className="small" id={descriptionId}>{description}</p>}
    </div>
  );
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
    const onHit = weapon.net ? " · restrains a Large or smaller creature with a physical form; no damage"
      : weapon.fixedDamage !== undefined ? ` · ${Math.max(0, weapon.fixedDamage + weapon.modifier)} damage on hit`
      : damage ? ` · ${damage.count}d${damage.sides}${formatModifier(weapon.modifier + rageBonus)} damage on hit` : "";
    return `d20${formatModifier(weapon.attackBonus)} to hit${onHit}`;
  }
  const healing = spellHealingExpression(spell, slotLevel, spellcastingModifier(character) ?? 0);
  if (healing) return `${healing} healing`;
  const temporary = spellTemporaryHpExpression(spell, slotLevel);
  if (temporary) return `${temporary} temporary HP`;
  if (spell.hpPool) {
    const { count, sides, upcast } = spell.hpPool;
    return `${count + upcast * Math.max(0, slotLevel - spell.level)}d${sides} hit point pool · lowest HP first`;
  }
  if (spell.group?.kind === "darts") {
    const count = spellTargetCount(spell, character.level, slotLevel);
    return `${count} darts · ${spell.damage} ${spell.damageType} each · automatic hits`;
  }
  const saveEffect = spell.halfOnSave ? " (half on a successful save)" : "";
  if (spellUsesZones(spell) && spell.saveAbility) {
    const damage = spellAreaDamageExpressions(spell, character.level, slotLevel, upcastDamageType)
      .map(({ type, expression }) => `${expression} ${type}`).join(" + ");
    return `Target ${ABILITY_LABELS[spell.saveAbility]} save (d20) · ${damage} damage${saveEffect}`;
  }
  const expression = spellDamageExpression(spell, character.level, slotLevel);
  const damage = expression && `${expression}${spell.damageType ? ` ${spell.damageType}` : ""} damage`;
  if (spell.resolution === "attack") {
    const onHit = damage ? ` · ${damage} on hit` : "";
    const attacks = spell.group?.kind === "rays" ? `${spellTargetCount(spell, character.level, slotLevel)} × ` : "";
    return `${attacks}d20${formatModifier(spellAttackBonus(character, spell) ?? 0)} to hit${onHit}`;
  }
  if (spell.saveAbility) return `Target ${ABILITY_LABELS[spell.saveAbility]} save (d20)${damage ? ` · ${damage}${saveEffect}` : ""}`;
  return damage || null;
}

interface Props {
  character: Character;
  party: Character[];
  combat: CombatState;
  characterLabel?: (actor: Combatant) => string;
  disabled: boolean;
  planning: boolean;
  focused: boolean;
  hasPlan: boolean;
  shortcut?: { action: string };
  onAction: (input: CombatActionInput, onError: (message: string) => void) => Promise<boolean>;
  onTargetPreview: (preview: CombatTargetPreview | null) => void;
  onViewEncounter: (button: HTMLButtonElement) => void;
  rollResult?: ReactNode;
}

export default function CombatActionsPanel({
  character, party, combat: liveCombat, characterLabel, disabled: locked, planning, focused, hasPlan, shortcut,
  onAction: performAction, onTargetPreview, onViewEncounter, rollResult,
}: Props) {
  const combat = useMemo(() => planning ? {
    ...liveCombat,
    turnIndex: liveCombat.combatants.findIndex(({ id }) => id === character.id),
    turn: undefined,
  } : liveCombat, [character.id, liveCombat, planning]);
  const disabled = locked || planning;
  const setupDisabled = locked && !planning;
  const [actionError, setActionError] = useState<string | null>(null);
  const [cureSelection, setCureSelection] = useState<{ turn: string; target: string; ids: string[] }>();
  const [appliedShortcut, setAppliedShortcut] = useState<typeof shortcut>();
  const onAction = (input: CombatActionInput) => {
    if (disabled) return Promise.resolve(false);
    setActionError(null);
    return performAction(input, setActionError);
  };
  const actionErrorNotice = actionError && <p className="combat-action-error form-error" role="alert">{actionError}</p>;
  const [choice, setChoice] = useState("attack");
  const [naturalChoice, setNaturalChoice] = useState<{ form: string; attack: import("@dnd/shared").NaturalAttack }>();
  const [volleyChoice, setVolleyChoice] = useState<{ turnId: string; zoneId: string }>();
  const [whirlwindChoice, setWhirlwindChoice] = useState<{ turnId: string; enabled: boolean }>();
  const [showWeapons, setShowWeapons] = useState(false);
  const [sneakTurn, setSneakTurn] = useState<string>();
  const [relentless, setRelentless] = useState(true);
  const [enterFrenzy, setEnterFrenzy] = useState(false);
  const [category, setCategory] = useState<typeof categories[number]>("Attacks");
  const [allActions, setAllActions] = useState(false);
  const showAdvanced = !focused || allActions;
  const [selectionId, setSelectionId] = useState("");
  const [potionTarget, setPotionTarget] = useState("");
  const [readyTrigger, setReadyTrigger] = useState("");
  const [readyTiming, setReadyTiming] = useState("0");
  const [groupSelections, setGroupSelections] = useState<string[]>([]);
  const [splitTargets, setSplitTargets] = useState(false);
  const [chosenSlot, setChosenSlot] = useState(0);
  const [chosenMetamagic, setMetamagic] = useState<{ turnId: string; spell: string; option: Metamagic }>();
  const [familiarChoice, setFamiliarChoice] = useState<{ turnId: string; spell: string; id: string }>();
  const [pactForm, setPactForm] = useState<Combatant["pactWeapon"]>();
  const [repellingChoice, setRepellingChoice] = useState<{ turnId: string; beams: boolean[] }>();
  const [heightenedChoice, setHeightenedChoice] = useState<{ turnId: string; spell: string; id: string }>();
  const [chosenDamageType, setChosenDamageType] = useState<DamageType>();
  const [condition, setCondition] = useState<"blinded" | "deafened">("blinded");
  const [chosenRestoration, setChosenRestoration] = useState<RestorableCondition>();
  const [chosenGreater, setChosenGreater] = useState<string>();
  const [restorationComponents, setRestorationComponents] = useState(false);
  const [cageForm, setCageForm] = useState<"box" | "bars">("box");
  const [ceilingFeet, setCeilingFeet] = useState(0);
  const [areaCreatures, setAreaCreatures] = useState<string[]>([]);
  const [sculptChoice, setSculptChoice] = useState<{ turnId: string; ids: string[] }>();
  const [carefulChoice, setCarefulChoice] = useState<{ turnId: string; spell: string; ids: string[] }>();
  const [chosenEnergyType, setChosenEnergyType] = useState<EnergyDamageType>("fire");
  const [hotZones, setHotZones] = useState<string[]>([]);
  const [sizeChange, setSizeChange] = useState<"enlarged" | "reduced">("enlarged");
  const [controlCast, setControlCast] = useState<ControlCast>();
  const [outsidersAway, setOutsidersAway] = useState(false);
  const [markTarget, setMarkTarget] = useState("");
  const [moonbeamZone, setMoonbeamZone] = useState("");
  const [guardianDamageType, setGuardianDamageType] = useState<"radiant" | "necrotic">("radiant");
  const [guardianExemptions, setGuardianExemptions] = useState<string[]>([]);
  const [companionId, setCompanionId] = useState("");
  const [destination, setDestination] = useState("");
  const [pushZone, setPushZone] = useState("");
  const [inspirationTarget, setInspirationTarget] = useState("");
  const [reckless, setReckless] = useState(false);
  const [throwHand, setThrowHand] = useState<"main" | "offhand">();
  const [selectedGuidance, setSelectedGuidance] = useState<string>();
  const [illusionKind, setIllusionKind] = useState<"image" | "sound">("image");
  const [illusionDescription, setIllusionDescription] = useState("");
  const dicePreviewId = useId();
  const movementCategoryId = useId();
  const categoryPickerId = useId();
  const turn = combatTurn(combat);
  const actor = currentCombatant(combat);
  const conditions = actor ? combatConditions(actor) : [];
  const incapacitatingCondition = actor && hasTimedCombatEffect(actor, "haste") ? "lethargic after Haste" : conditions
    .find((status) => status === "paralyzed" || status === "petrified" || status === "stunned" || status === "unconscious" || status === "banished");
  const rageThroughSurprise = actor && canRageThroughSurprise(combat, actor, character);
  const guidanceId = actor && rollCantripSource(combat, actor.id, "guidance")?.concentration?.id;
  const useGuidance = Boolean(guidanceId && selectedGuidance === guidanceId);
  const enemyLabels = combatEnemyLabels(combat);
  const supplies = characterSupplies(character);
  const bonusUsed = !spendBonusAction(turn).ok;
  const hasteAction = spendHasteAction(turn).ok;
  const markTargets = actor ? huntersMarkTargets(combat, actor) : [];
  const markedChoice = markTargets.find(({ id }) => id === markTarget) ?? markTargets[0];
  const injured = actor && actor.hp < actor.maxHp;
  const silenced = Boolean(actor && isSilenced(combat, actor));
  const invocationSpells = atWillInvocationSpells(character, "combat");
  const thiefOfFiveFates = hasThiefOfFiveFates(character);
  const characterSpellList = [...invocationSpells, ...(thiefOfFiveFates ? [SPELLS.bane] : []), ...characterSpells(character).filter(spell =>
    !invocationSpells.some(({ key }) => key === spell.key))].filter(spell => canCastInForm(character, actor?.wildShape, spell));
   const canCastSpecial = (!silenced || (character.className === "druid" && character.level >= 20)) &&
     !actor?.antimagicSuppressed && characterSpellList.length > 0 && !actor?.rage && !conditions.includes("feebleminded");
  const hasSustainedSpells = characterSpellList.some(({ key }) => SustainedSpellKeySchema.safeParse(key).success);
   const hasBattlefieldSpells = characterSpellList.some(({ key }) => key === "arcane_hand" || key === "telekinesis");
   const hasFormSpell = characterSpellList.some(({ key }) => formSpells.some((spell) => spell === key));
   const canUseWish = canCastSpecial && characterSpellList.some(({ key }) => key === "wish");
   const activeFormSpell = actor?.concentration?.spell === "shapechange" || actor?.concentration?.spell === "animal_shapes";
  const canCastWeapon = canCastSpecial && characterSpellList.some(({ key }) => key === "spiritual_weapon");
  const canCastRevivify = canCastSpecial && characterSpellList.some(({ key }) => key === "revivify");
  const spiritualWeapon = activeSpiritualWeapon(combat, actor);
   const knownSpells = actor?.antimagicSuppressed || conditions.includes("feebleminded") ? [] : characterSpellList.filter(supportsCombatSpell);
   const availableSpells = knownSpells.filter((candidate) => !silenced || !hasVerbalComponent(candidate, character) ||
     (!planning && canUseMetamagic(character, candidate, "subtle")));
   const blockedSpells = silenced ? knownSpells.filter(spell => !availableSpells.includes(spell)) : [];
   const massHeal = availableSpells.find(({ key }) => key === "mass_heal");
   const spells = availableSpells.filter(({ key }) => key !== "mass_heal");
  const bonusCategory = category === "Bonus actions";
   const classCategory = category === "Class abilities";
    const pactBlade = hasPactBlade(character);
    const pactForms = classCategory && pactBlade ? pactWeaponOptions(character) : [];
    const pactChoice = pactForms.find(form => form === pactForm) ?? pactForms[0];
    const conjurePact = pactChoice ? changePactWeapon(combat, character, { kind: "conjure-pact-weapon", weapon: pactChoice }) : undefined;
    const dismissPact = classCategory && (actor?.pactWeapon || actor?.pactWeaponDrop) ?
      changePactWeapon(combat, character, { kind: "dismiss-pact-weapon" }) : undefined;
    const retrievePact = classCategory && actor?.pactWeaponDrop ?
      changePactWeapon(combat, character, { kind: "retrieve-pact-weapon" }) : undefined;
  const bonusSpells = spells.filter(({ castingTime }) => castingTime === "bonus action");
  const stabilize = choice === "stabilize";
  const shove = choice === "shove";
  const grapple = choice === "grapple";
  const help = choice === "help";
  const support = category === "Heal & aid";
  const supportMenu = support && !help && !stabilize;
  const martialArts = canUseMartialArts(character);
  const offhand = choice === "offhand";
  const frenzy = choice === "frenzy";
  const frenzyBudget = actor && isBerserker(character) && actor.rage?.frenzyFromRound
    ? spendFrenzyAttack(turn, character, actor, combat.round) : undefined;
  const canEquipOffhand = !actor?.wildShape && !actor?.thrownOffhand && canDualWield(character);
  const flurryStrike = turn.flurryStrikes === 1 ? "flurry-follow-up" : "flurry-of-blows";
  const monkStrike = choice === "flurry-of-blows" ? flurryStrike
    : choice === "unarmed" || choice === "martial-arts" ? choice : undefined;
  const allies = useMemo(() => actor ? stabilizationTargets(combat, actor) : [], [actor, combat]);
  const dying = combat.combatants.filter(c => c.kind === "pc" && !c.withdrawn && c.id !== actor?.id && isDying(c));
  const recipients = actor ? potionRecipients(combat, actor) : [];
  const potionAlly = recipients.find(({ id }) => id === potionTarget && id !== actor?.id);
  const canDrink = recipients.some(({ id }) => id === actor?.id);
  const canUsePotions = !actor?.wildShape && !actor?.antimagicSuppressed && !conditions.includes("feebleminded");
  const potions = ownedHealingPotions(supplies.inventory);
   const baseSpell = spells.find(({ key }) => key === choice);
   const atWill = invocationSpells.some(({ key }) => key === baseSpell?.key);
   const metamagic = !planning && baseSpell && chosenMetamagic?.turnId === turn.id && chosenMetamagic.spell === baseSpell.key
     ? chosenMetamagic.option : undefined;
   const modifiedSpell = baseSpell && metamagic ? canUseMetamagic(character, baseSpell, metamagic) : undefined;
   const spell = modifiedSpell ?? baseSpell;
   const metamagicOptions = baseSpell && !planning
     ? (supplies.metamagic ?? []).filter(option => metamagicSpell(baseSpell, option)) : [];
   const spellSetupProblem = (candidate: Spell) =>
     candidate.key === "bane" && thiefOfFiveFates && supplies.thiefOfFiveFatesSpent ? "Thief of Five Fates spent until long rest"
       : !combat.layout && (spellUsesZones(candidate) || candidate.key === "light") ? "requires positioned combat"
      : candidate.key === "shillelagh" && !shillelaghWeapon(character) ? "equip a club or quarterstaff" : null;
    const spellBlocker = spell && (metamagic && !modifiedSpell ? "not enough sorcery points"
     : silenced && hasVerbalComponent(spell, character) && metamagic !== "subtle" ? "choose Subtle Spell to cast inside Silence"
      : spellSetupProblem(spell));
    const readyMetamagic = metamagic === "distant" || metamagic === "subtle" || metamagic === "extended" ? metamagic : undefined;
   const slots = spell && !atWill ? combatSpellSlotLevels(character, spell).filter(level =>
     metamagic !== "twinned" || Boolean(baseSpell && canUseMetamagic(character, baseSpell, metamagic, false, level))) : [];
    const lostSlot = Boolean(hasPlan && spell && !atWill && chosenSlot && !slots.includes(chosenSlot));
   const slotLevel = slots.includes(chosenSlot) ? chosenSlot : lostSlot ? undefined : slots[0];
  const usesTargetForm = category === "Attacks" || (support && (help || stabilize)) ||
     (category === "Spells" && Boolean(spell)) || (bonusCategory && Boolean(spell || monkStrike || offhand || (frenzy && frenzyBudget)));
   const hasBonusTargetOptions = martialArts || canEquipOffhand || frenzyBudget || bonusSpells.length > 0;
  const showTargetPicker = usesTargetForm || (bonusCategory && hasBonusTargetOptions);
  const selfSpell = spell?.range === "self";
  const groupSpell = spell?.group ? spell : undefined;
  const darts = groupSpell?.group?.kind === "darts";
  const areaSpell = spellUsesZones(spell) ? spell : undefined;
  const placingGuardians = areaSpell?.key === "spirit_guardians";
  const prismaticWall = areaSpell?.key === "prismatic_wall";
  const origins = useMemo(() => actor && areaSpell ? spellAreaOrigins(combat, actor, areaSpell) : [], [actor, areaSpell, combat]);
  const origin = placingGuardians ? origins[0] : origins.find(({ id }) => id === selectionId);
   const visibleForGuardians = (placingGuardians || prismaticWall) && actor ? combat.combatants.filter((candidate) =>
    candidate.id !== actor.id && isCombatTarget(candidate) && canSeeCombatant(combat, actor, candidate)) : [];
  const moonbeamOptions = actor ? moonbeamDestinations(combat, actor) : [];
  const moonbeamDestination = moonbeamOptions.find(({ id }) => id === moonbeamZone);
  const originId = origin?.id;
  const shape = areaSpell?.areaShape;
  const layout = combat.layout;
  const selectedZones = origin ? [origin.id, ...groupSelections] : [];
  const heatChoices = areaSpell?.key === "wall_of_fire" && layout ? wallHeatChoices(layout, selectedZones) : [];
   const placement = areaSpell?.key === "forcecage" ? { cageForm } : areaSpell?.key === "reverse_gravity"
     ? { ceilingFeet: ceilingFeet || undefined, anchorIds: areaCreatures }
     : areaSpell?.key === "storm_of_vengeance" ? { lightningIds: areaCreatures } : shape && origin ? {
    additionalZones: groupSelections,
    ...(areaSpell?.key === "wall_of_fire" && { hotZones: hotZones.filter((id) => heatChoices.some((zone) => zone.id === id)) }),
  } : undefined;
  const placementIncomplete = Boolean(areaSpell && origin && placement &&
    !validAreaPlacement(combat, areaSpell, origin.id, placement, origins.map(({ id }) => id)));
  const moreAreaZones = shape && origin && groupSelections.length < (shape.kind === "meteors" ? 3 : 9)
    ? origins.filter(({ id }) => !selectedZones.includes(id) &&
      (shape.kind !== "wall" || Boolean(layout && validWallZones(layout, [...selectedZones, id], shape.length)))) : [];
  const placingLights = areaSpell?.key === "dancing_lights";
  const placingIllusion = areaSpell?.key === "minor_illusion";
  const illusions = actor ? minorIllusionOptions(combat, actor) : [];
  const additionalLightZones = groupSelections.filter(Boolean);
   const lightsError = placingLights && actor && origin
     ? dancingLightsBlocker(combat, actor, [origin.id, ...additionalLightZones], undefined, metamagic === "distant") : undefined;
  const companions = actor && areaSpell ? spellTeleportCompanions(combat, actor, areaSpell) : [];
  const companion = companions.find(({ id }) => id === companionId);
  const areaTargets = useMemo(() => {
    if (!originId || !areaSpell) return [];
    // Multi-zone walls and overlapping bursts use each selected center once.
    const centers = areaSpell.areaShape ? [originId, ...groupSelections] : [originId];
    return [...new Set(centers.flatMap(id => spellAreaTargets(combat, id, areaSpell, slotLevel)))];
  }, [areaSpell, combat, originId, slotLevel, groupSelections]);
  const sculptLimit = areaSpell && slotLevel ? sculptSpellLimit(character, areaSpell, slotLevel) : 0;
  const sculptCandidates = sculptLimit && actor && areaSpell && origin && slotLevel
    ? sculptSpellTargets(combat, actor, areaSpell, origin.id, slotLevel, placement) : [];
  const sculptedIds = sculptChoice?.turnId === turn.id
    ? sculptChoice.ids.filter(id => sculptCandidates.some(target => target.id === id)).slice(0, sculptLimit) : [];
   const areaZones = origin && areaSpell?.areaEffect
     ? shape?.kind === "wall" ? selectedZones : spellAreaZoneIds(combat, origin.id, areaSpell, slotLevel) : [];
  const showAreaZones = areaZones.length > 0 && areaSpell?.resolution === "ward" && areaSpell.key !== "grease";
    const beastStrike = actor && turn.beastMultiattack ? beastMultiattackStrike(turn, actor) : undefined;
    const normalBudget = choice === "attack" && beastStrike ? { ok: true as const, turn: beastStrike.turn }
      : frenzy && frenzyBudget ? frenzyBudget : choice === "attack" || monkStrike || offhand || shove || grapple
     ? spendWeaponAttack(shove || grapple ? { ...turn, hasted: undefined } : turn, character, monkStrike, offhand) : spendCombatAction(turn, spell);
  const actionAvailable = spendCombatAction(turn).ok && turn.control?.kind !== "curse";
  const readyDisabled = disabled || !actionAvailable || Boolean(combat.timeStop);
   const readyOnEntry = readyTiming.startsWith("enter:");
  const readyOnSpell = readyTiming.startsWith("spell:");
  const readyOnAttack = readyTiming.startsWith("attack:");
  const automaticReadyDistance = combat.layout && actor?.zoneId ? Number(readyTiming.split(":").at(-1)) || undefined : undefined;
  const readyTriggerSelection = {
    trigger: readyTrigger.trim(),
    enemyTurnWithinFeet: readyOnEntry || readyOnSpell || readyOnAttack ? undefined : automaticReadyDistance,
    enemyEntersWithinFeet: readyOnEntry ? automaticReadyDistance : undefined,
    enemyCastsWithinFeet: readyOnSpell ? automaticReadyDistance : undefined,
    enemyAttacksWithinFeet: readyOnAttack ? automaticReadyDistance : undefined,
  };
  const readyPreparation = { ...readyTriggerSelection, trigger: readyTriggerDescription(readyTriggerSelection) };
  const readyTriggerField = <>
    {combat.layout && actor?.zoneId && <label className="field"><span>Ready trigger timing</span>
      <select value={readyTiming} disabled={readyDisabled} onChange={(event) => setReadyTiming(event.target.value)}>
        <option value={0}>Host confirms a custom trigger</option>
        <optgroup label="Enemy starts its turn">
          {[5, 10, 30, 60, 120].map((feet) =>
            <option key={feet} value={feet}>Visible enemy starts its turn within {feet} ft</option>)}
        </optgroup>
         <optgroup label="Enemy moves into range">
          {[5, 10, 30, 60, 120].map((feet) =>
            <option key={feet} value={`enter:${feet}`}>Visible enemy moves within {feet} ft</option>)}
         </optgroup>
        <optgroup label="Enemy finishes casting a spell">
          {[5, 10, 30, 60, 120].map((feet) =>
            <option key={feet} value={`spell:${feet}`}>Visible enemy finishes casting within {feet} ft</option>)}
        </optgroup>
        <optgroup label="Enemy finishes a weapon attack">
          {[5, 10, 30, 60, 120].map((feet) =>
            <option key={feet} value={`attack:${feet}`}>Visible enemy finishes a weapon attack within {feet} ft</option>)}
        </optgroup>
      </select>
    </label>}
    {!automaticReadyDistance && <label className="field"><span>Perceivable trigger</span>
      <input type="text" value={readyTrigger} maxLength={200} disabled={readyDisabled}
        onChange={(event) => setReadyTrigger(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") event.preventDefault(); }} />
    </label>}
  </>;
   const beast = actor && wildShapeStats(actor);
   const heldTarget = actor && combat.combatants.find(candidate => candidate.grapple?.sourceId === actor.id && !swallowedBy(candidate));
   const swallowAvailable = Boolean(actor && heldTarget && canSwallow(combat, actor, heldTarget));
   const naturalAttack = choice === "attack" && beastStrike ? beastStrike.naturalAttack
     : choice === "attack" && !turn.beastMultiattack && naturalChoice?.form === beast?.key &&
       (naturalChoice?.attack !== "swallow" || swallowAvailable) ? naturalChoice?.attack : undefined;
   const equippedWeapon = characterWeapon(character, actor ?? undefined, false, false, false, false, naturalAttack,
     Boolean(actor && mountedSteed(combat, actor)));
   const offhandWeapon = characterWeapon(character, actor ?? undefined, false, true);
   const availableProjectile = choice === "attack" || offhand ? throwableWeapon(character, actor ?? undefined, offhand) : undefined;
   const projectile = availableProjectile?.pact && !combat.layout ? undefined : availableProjectile;
  const hand = offhand ? "offhand" : "main";
  const thrown = projectile && projectile.remaining > 0 && (throwHand === hand || projectile.automatic) ? true : undefined;
  const frenzyWeapon = equippedWeapon.range || (equippedWeapon.twoHanded && heldTarget)
    ? characterWeapon(character, actor ?? undefined, true) : equippedWeapon;
  const weapon = frenzy ? frenzyWeapon : thrown ? characterWeapon(character, actor ?? undefined, false, offhand, true)
    : offhand ? offhandWeapon : monkStrike ? characterWeapon(character, actor ?? undefined, true) : equippedWeapon;
  const monsterGrapple = actor?.grapple && "escapeDc" in actor.grapple ? actor.grapple : undefined;
  const swallower = actor && combat.combatants.find(candidate => candidate.id === swallowedBy(actor));
  const ammo = choice === "attack" ? ammunitionStatus(character, weapon, Boolean(heldTarget)) : undefined;
  const multiattack = !planning && choice === "attack" && !turn.slowed && combat.layout && hunterMultiattack(character);
  const whirlwindAvailable = multiattack === "whirlwind" && !weapon.range && !thrown;
  const whirlwindTargets = useMemo(() => whirlwindAvailable ? combat.combatants.filter(candidate =>
    spendWhirlwindStrike(combat, character, candidate).ok) : [], [whirlwindAvailable, combat, character]);
  const whirlwind = whirlwindAvailable && (whirlwindChoice?.turnId === turn.id ? whirlwindChoice.enabled :
    turn.whirlwind && whirlwindTargets.length) ? true : undefined;
  const volleyAvailable = multiattack === "volley" && weapon.ammunition && !weapon.loading;
  const volleyCenters = useMemo(() => volleyAvailable ? combat.layout?.zones.filter(zone =>
    combat.combatants.some(candidate => candidate.kind === "monster" && spendVolleyShot(combat, character, candidate, zone.id).ok)) ?? [] : [],
    [volleyAvailable, combat, character]);
  const volleyZoneId = volleyAvailable && volleyChoice?.turnId === turn.id ? volleyChoice.zoneId || undefined
    : volleyAvailable && turn.volley && volleyCenters.length ? turn.volley.zoneId : undefined;
  const shieldBlocksWeapon = choice === "attack" && weapon.twoHanded && character.supplies?.equipment?.shield;
  const handsBlocked = Boolean(ammo?.error || shieldBlocksWeapon || (choice === "attack" && weapon.twoHanded && heldTarget));
   const canBeReckless = !offhand && character.className === "barbarian" && character.level >= 2 && weapon.ability === "str" && !weapon.range;
  const bonusHide = bonusHideFeature(character);
  const cunningAction = bonusHide === "Cunning Action";
  const expeditiousDash = actor && isConcentratingOn(actor, "expeditious_retreat");
  const canHide = Boolean(actor && hidingObservers(combat, actor).length);
  const supremeSneak = actor && canSupremeSneak(combat, actor) && (turn.supremeSneak || sneakTurn === turn.id) ? true : undefined;
  const bardTargets = character.className === "bard" && actor ? inspirationTargets(combat, actor) : [];
  const bardTarget = bardTargets.find(({ id }) => id === inspirationTarget);
  const bardUses = Math.max(0, inspirationUses(character) - (supplies.inspirationSpent ?? 0));
  const rageRemaining = Math.max(0, rageUses(character.level) - (supplies.rageSpent ?? 0));
  const surgeRemaining = actionSurgeRemaining(character);
  const ki = kiRemaining(character);
  const palm = actor?.quiveringPalm;
  const palmTarget = palm && combat.combatants.find(({ id }) => id === palm.targetId);
  const clericChanneling = character.className === "cleric" && channelDivinityUses(character.level) > 0;
  const druidWildShape = character.className === "druid" && character.level >= 2;
  const channelDivinity = channelDivinityRemaining(character);
  const destroyUndead = clericChanneling ? destroyUndeadThreshold(character.level) : undefined;
  const familiars = !planning && !metamagic && actor && spell ? touchSpellFamiliars(combat, actor, spell) : [];
  const familiar = familiarChoice?.turnId === turn.id && familiarChoice.spell === spell?.key
    ? familiars.find(({ id }) => id === familiarChoice.id) : undefined;
  const spellOrigin = familiar ?? actor;
  const range = stabilize || shove || grapple || help ? 5 : spell ? spellRangeFeet(spell)
    : actor ? weaponDistanceLimit(combat, actor, weapon) : weapon.longRange ?? weapon.range ?? weapon.reach ?? 5;
  const allowApproach=!planning && choice==="attack" && !weapon.range && !thrown && !monkStrike &&
    !frenzy && !offhand && !whirlwind && !volleyZoneId && naturalAttack===undefined;
  const targetOptions = useMemo(() => {
    const targets = areaSpell && groupSpell && actor ? areaTargets.filter((candidate) => !combatTargetBlocker(combat, actor, candidate, groupSpell))
      : stabilize ? allies : (shove || grapple) && actor ? maneuverTargets(combat, actor, character, shove ? "shove" : "grapple")
       : help && actor ? nearbyEnemies(combat, actor) : combatActionTargets(combat, spell, spellOrigin ?? undefined);
    return targets.filter(candidate => naturalAttack === "swallow" ? candidate.id === heldTarget?.id : whirlwind ? whirlwindTargets.includes(candidate) :
      volleyZoneId ? spendVolleyShot(combat, character, candidate, volleyZoneId).ok :
      spell?.key !== "produce_flame" || combat.layout || candidate.id !== actor?.id).map((candidate) => {
       const distance = spellOrigin ? encounterEffectDistance(combat, spellOrigin, candidate) : null;
      const inRange=Boolean(areaSpell) || distance===null || (range!==null && distance<=range);
      const approach=!inRange && allowApproach ? meleeApproach(combat,character,candidate.id) : undefined;
      return { candidate, distance, approach, inRange: inRange || !!approach };
    });
   }, [actor, allies, areaSpell, areaTargets, character, combat, grapple, groupSpell, heldTarget, help, naturalAttack,
     range, shove, spell, spellOrigin, stabilize, volleyZoneId, whirlwind, whirlwindTargets,allowApproach]);
  const blockedTargets = usesTargetForm && actor && !areaSpell && !selfSpell && !stabilize && !help && !shove && !grapple
    ? combat.combatants.flatMap((candidate) => {
      if (candidate.id === actor.id || (!spell && partySide(candidate) === partySide(actor)) || !isCombatTarget(candidate)) return [];
       const reason = combatTargetBlocker(combat, familiar ?? actor, candidate, spell);
      return reason && reason !== "Hidden from you." ? [{ candidate, reason }] : [];
    })
    : [];
  const hasTargetInRange = targetOptions.some(({ inRange }) => inRange);
  const eligibleTarget = (id: string | undefined) =>
    targetOptions.find(({ candidate, inRange }) => inRange && candidate.id === id)?.candidate;
  const defaultsToEnemy = spell
    ? spell.resolution === "attack" || spell.resolution === "save" || spell.resolution === "condition" ||
      spell.damage !== undefined || spell.key === "true_strike"
    : !stabilize;
  // A mapless encounter has no distances, so ties keep encounter order.
  const nearestEnemy = defaultsToEnemy && actor
    ? targetOptions.filter(({ candidate, inRange }) => inRange && partySide(candidate) !== partySide(actor))
      .sort((a, b) => (a.distance ?? 0) - (b.distance ?? 0))[0]?.candidate
    : undefined;
   const defaultTarget = eligibleTarget(selectionId) ?? (planning || (hasPlan && selectionId) ? undefined : nearestEnemy);
  const target = selfSpell ? eligibleTarget(actor?.id) : defaultTarget;
  const approach=targetOptions.find(o=>o.candidate.id===target?.id)?.approach;
  const budget = whirlwind ? target ? spendWhirlwindStrike(combat, character, target)
    : { ok: false as const, error: "No eligible Whirlwind target remains within 5 feet." }
    : volleyZoneId ? target ? spendVolleyShot(combat, character, target, volleyZoneId)
    : { ok: false as const, error: "No eligible Volley target remains at this center." } : normalBudget;
  const arcanum = spell && mysticArcanumStatus(character, spell);
   const groupLimit = groupSpell ? familiar ? 1 : spellTargetCount(groupSpell, character.level, slotLevel ?? groupSpell.level) : 0;
    const groupCount = groupSpell?.key === "beacon_of_hope" || groupSpell?.key === "holy_aura" || groupSpell?.key === "compulsion"
      ? Math.min(groupLimit, targetOptions.filter(({ inRange }) => inRange).length) : groupLimit;
  const repeatedHits = darts || groupSpell?.group?.kind === "rays";
  const hitLabel = darts ? "darts" : "attacks";
  const groupSelectionIds = Array.from({ length: groupCount }, (_, index) => {
    if (repeatedHits && !splitTargets) return target?.id ?? "";
     if (index === 0 || repeatedHits) {
       if (hasPlan && groupSelections[index] && !eligibleTarget(groupSelections[index])) return "";
       return eligibleTarget(groupSelections[index])?.id ?? defaultTarget?.id ?? "";
     }
    return groupSelections[index] ?? "";
  });
  const chain = groupSpell?.group?.kind === "chain" ? groupSpell : undefined;
  const chainPrimary = chain && eligibleTarget(groupSelectionIds[0]);
  const jumpOptions = chain && chainPrimary ? spellChainSecondaryTargets(combat, chain, chainPrimary).map((candidate) => ({
    candidate, distance: encounterEffectDistance(combat, chainPrimary, candidate), inRange: true,
  })) : [];
  const restoreChoices = target && spell?.resolution === "restore"
    ? spell.restores?.filter((status) => combatConditions(target).includes(status)) ?? []
    : [];
  const restoreCondition = restoreChoices.find((status) => status === chosenRestoration) ?? restoreChoices[0];
   const greaterChoices = (["charmed", "petrified", "curse", "contact madness", "feebleminded", "exhaustion"] as const).filter((choice) => target &&
    (choice === "exhaustion" ? target.exhaustion : combatConditions(target).includes(choice === "curse" ? "cursed" : choice)));
  const greaterRestoration = spell?.key === "greater_restoration"
    ? greaterChoices.find((choice) => choice === chosenGreater) ?? greaterChoices[0] : undefined;
   const defensiveConfirmation = spell && defensiveCastConfirmation[spell.key];
    const missingConfirmation = (spell?.key === "greater_restoration" && (!greaterRestoration || !restorationComponents)) ||
      ((spell?.key === "true_seeing" || defensiveConfirmation) && !restorationComponents);
  const energyType = spell?.key === "protection_from_energy" ? chosenEnergyType
    : spell?.key === "fire_shield" ? chosenEnergyType === "cold" ? "cold" : "fire" : undefined;
  const pushOptions = shove && actor && target ? shoveDestinations(combat, actor, target) : [];
  const pushDestination = pushOptions.find(({ zoneId }) => zoneId === pushZone)?.zoneId;
  const destinations = useMemo(() => actor ? encounterDestinations(combat, actor) : [], [actor, combat]);
  const movement = actor ? remainingMovement(combat, actor) : 0;
  const moveBlockedBy = conditions.find((status) => status === "grappled" || status === "restrained" || status === "hypnotized");
  const prone = Boolean(actor?.conditions.includes("prone"));
  const standCost = actor && prone ? standUpCost(combat, actor) : 0;
  const canStand = actor && prone && Boolean(standUp(combat, actor));
  const movementHintId = useId();
  const standHintId = useId();
  const retreatCost = actor ? retreatMovementCost(actor, combat) : 0;
   const path = destinations.find(({ zoneId, moveCost, movement }) => zoneId === destination && moveCost <= movement);
   const planIssue = !hasPlan ? null
     : category === "Defense & movement" && destination && !path ? "That destination is no longer reachable. Choose another path."
     : category === "Spells" && choice && !spell ? "That spell is no longer available. Choose another action."
     : lostSlot ? "Your planned spell slot is no longer available. Choose a slot."
     : areaSpell && selectionId && !origin ? "You can no longer aim at that zone. Choose another."
     : usesTargetForm && !areaSpell && !selfSpell && selectionId && !eligibleTarget(selectionId)
       ? "Your planned target is no longer eligible. Choose another."
     : groupSpell && groupSelections.some((id, index) => id && id !== groupSelectionIds[index])
       ? "One or more planned targets are no longer eligible. Review your targets."
     : null;
  const zone = combat.layout?.zones.find(({ id }) => id === actor?.zoneId);
  const attacksPerAction = weapon.loading || equippedWeapon.net ? 1 : weaponAttacksPerAction(character);
  const attacksLeft = !turn.netAttack && !turn.slowed && !turn.flurryStrikes && turn.weaponAttacks ? Math.max(0, attacksPerAction - turn.weaponAttacks) : 0;
  const surgeAttacksLeft = !turn.surgeNetAttack && turn.surgeWeaponAttacks ? Math.max(0, attacksPerAction - turn.surgeWeaponAttacks) : 0;
  const bonusMovement = zone && (cunningAction || expeditiousDash);
    const hasBonusOptions = canCastWeapon || spiritualWeapon || hasBonusTargetOptions || bonusHide || bonusMovement || actor?.concentration?.dancingLights ||
      (actor && (activeArcaneHand(actor) || actor.concentration?.spell === "compulsion")) ||
    ["fighter", "barbarian", "bard"].includes(character.className) ||
    (character.className === "monk" && character.level >= 2) || sorceryPointLimit(character) > 0;
  const atExit = actor ? isEncounterExit(combat, actor) : false;
  const moveThreats = actor && path ? opportunityAttackers(combat, actor, path.zoneId) : [];
  const retreatThreats = actor && atExit ? opportunityAttackers(combat, actor, null) : [];
   const noSlot = Boolean(spell && spell.level > 0 && slotLevel === undefined && !atWill);
  const damageTypes = areaSpell ? areaUpcastDamageTypes(areaSpell, slotLevel ?? 0) : [];
  const upcastDamageType = damageTypes.find((type) => type === chosenDamageType) ?? damageTypes[0];
  const groupTargets = groupSelectionIds.filter(Boolean);
  const carefulLimit = metamagic === "careful" ? carefulSpellLimit(character) : 0;
  const carefulCandidates = carefulLimit && actor
    ? (areaSpell ? areaTargets : combat.combatants.filter(candidate => groupTargets.includes(candidate.id)))
      .filter(candidate => candidate.id === actor.id || canLocateCombatant(combat, actor, candidate)) : [];
  const carefulIds = carefulChoice?.turnId === turn.id && carefulChoice?.spell === spell?.key
    ? carefulChoice?.ids.filter(id => carefulCandidates.some(target => target.id === id)).slice(0, carefulLimit) ?? [] : [];
  const carefulIncomplete = metamagic === "careful" && !carefulIds.length;
  const showRepellingBlast = !planning && groupSpell?.key === "eldritch_blast" && Boolean(combat.layout) && hasRepellingBlast(character);
  const repellingBeams = showRepellingBlast ? Array.from({ length: groupCount }, (_, index) =>
    repellingChoice?.turnId === turn.id && Boolean(repellingChoice.beams[index])) : [];
  const chooseHeightenedTarget = metamagic === "heightened" && Boolean(areaSpell || groupSpell);
  const heightenedCandidates = chooseHeightenedTarget && actor
    ? (areaSpell ? areaTargets : combat.combatants.filter(candidate => groupTargets.includes(candidate.id)))
      .filter(candidate => canLocateCombatant(combat, actor, candidate)) : [];
  const heightenedId = heightenedChoice?.turnId === turn.id && heightenedChoice?.spell === spell?.key
    ? heightenedChoice?.id : undefined;
  const heightenedTargetId = heightenedCandidates.length === 1 ? heightenedCandidates[0].id
    : heightenedCandidates.find(candidate => candidate.id === heightenedId)?.id;
   const heightenedNeedsSave = metamagic === "heightened" && actor && target && (
     spell?.key === "enlarge_reduce" && target.kind === actor.kind ||
     spell?.key === "light" && (partySide(target) === partySide(actor) || automaticallyFailsCombatSave(target, "dex")));
  const heightenedIncomplete = (chooseHeightenedTarget && !heightenedTargetId) || heightenedNeedsSave;
  const groupError = groupSpell
     ? validateSpellGroupTargets(combat, character, groupSpell, slotLevel ?? groupSpell.level, groupTargets, origin?.id, undefined, familiar)
    : undefined;
  const groupReady = Boolean(groupSpell && !groupError);
  const holdingFlame = spell?.key === "produce_flame" && target?.id === actor?.id;
  const chooseTarget = useCallback((id: string) => {
    setSelectionId(id);
    setPushZone("");
  }, []);
  const chooseGroupTarget = useCallback((index: number, id: string) => {
    setGroupSelections((previous) => Array.from({ length: groupCount }, (_, position) =>
      position === index ? id : chain && index === 0 ? "" : previous[position] ?? ""));
  }, [chain, groupCount]);
  const groupedTarget = Boolean(groupSpell && (!repeatedHits || splitTargets));
  const selectedId = category === "Defense & movement" ? path?.zoneId
    : areaSpell ? originId : groupedTarget ? groupSelectionIds[0] : target?.id;
  const targetName = (candidate: Combatant) => enemyLabels.get(candidate.id) ?? candidate.name;
  const allegiance = (candidate: Combatant) => candidate.id === character.id ? "self" : partySide(candidate) ? "ally" : "enemy";
  const selectedCreature = usesTargetForm && !areaSpell ? combat.combatants.find(({ id }) => id === selectedId) : undefined;
  const selectedName = category === "Defense & movement" ? path?.name : usesTargetForm && areaSpell ? origin?.name
    : selectedCreature && targetName(selectedCreature);
  useEffect(() => {
     if (setupDisabled || incapacitatingCondition || rageThroughSurprise) {
      onTargetPreview(null);
    } else if (category === "Defense & movement") {
       const moveCosts = new Map(destinations.filter(({ moveCost, movement }) => moveCost <= movement)
         .map(({ zoneId, moveCost }) => [zoneId, moveCost]));
       onTargetPreview({ combat: liveCombat, kind: "move", zoneIds: [...moveCosts.keys()], moveCosts, planning, selectedId, choose: setDestination });
    } else if (usesTargetForm && areaSpell) {
       onTargetPreview({ combat: liveCombat, kind: "area", zoneIds: origins.map(({ id }) => id),
         areaIds: areaTargets.filter(candidate => actor && (actor.id === candidate.id || canLocateCombatant(combat, actor, candidate)))
           .map(candidate => candidate.id), planning, selectedId, choose: chooseTarget });
    } else if (usesTargetForm) {
      const eligible = targetOptions.filter(({ inRange }) => inRange).map(({ candidate }) => candidate);
      onTargetPreview({
         combat: liveCombat, kind: "creature", planning, selectedId, firstTarget: groupedTarget,
        zoneIds: [...new Set(eligible.flatMap(({ zoneId }) => zoneId ? [zoneId] : []))],
        targetIds: eligible.map(({ id }) => id),
        choose: groupedTarget ? (id) => chooseGroupTarget(0, id) : chooseTarget,
      });
    } else {
      onTargetPreview(null);
    }
   }, [actor, areaTargets, combat, areaSpell, category, chooseGroupTarget, chooseTarget, destinations, groupedTarget,
     incapacitatingCondition, liveCombat, onTargetPreview, origins, planning, rageThroughSurprise, selectedId, setupDisabled, targetOptions, usesTargetForm]);
  const actionDescription = shove ? "Replace one attack to knock an enemy within 5 feet prone or push it 5 feet away if there’s room."
    : grapple ? "Replace one attack to grab an enemy within 5 feet with a free hand. Its speed becomes 0 until it breaks free or you let go."
    : help ? "Distract an enemy within 5 feet. The next ally to attack it before your next turn has advantage."
    : stabilize ? "Make a Wisdom (Medicine) check to stop a dying ally from making death saves. This does not restore HP."
    : null;
  const dice = noSlot || help || holdingFlame ? null : shove || grapple ? "Athletics vs. target Athletics or Acrobatics"
    : spell?.key === "light" && target?.kind === "monster" ? "Target Dexterity save (d20)"
    : actionDice(character, weapon, spell, slotLevel ?? 0, Boolean(actor?.rage), stabilize, upcastDamageType);

  const chooseAction = (action: string, targetId = "") => {
    setActionError(null);
    setChoice(action);
    setSelectionId(targetId);
    setGroupSelections([]);
    setHotZones([]);
    setSplitTargets(false);
     const nextSpell = planning ? spells.find(({ key }) => key === action) : undefined;
      setChosenSlot(nextSpell && !invocationSpells.includes(nextSpell) ? combatSpellSlotLevels(character, nextSpell)[0] ?? 0 : 0);
    setChosenDamageType(undefined);
    setCondition("blinded");
    setChosenRestoration(undefined);
    setChosenGreater(undefined);
     setRestorationComponents(false);
     setCageForm("box");
     setCeilingFeet(0);
     setAreaCreatures([]);
     setSculptChoice(undefined);
    setChosenEnergyType("fire");
    setControlCast(undefined);
    setOutsidersAway(false);
    setCompanionId("");
    setPushZone("");
  };

  const selectCategory = (item: typeof categories[number], action?: string) => {
    if (item === category && !action && !support) return;
    setCategory(item);
    chooseAction(action ?? (item === "Bonus actions" || item === "Heal & aid" ? ""
      : item === "Spells" ? (focused ? "" : spells[0]?.key ?? "") : "attack"));
  };

  const openMovement = () => {
    const tab = document.getElementById(movementCategoryId);
    const control = tab?.getClientRects().length ? tab : document.getElementById(categoryPickerId);
    control?.focus();
    selectCategory("Defense & movement");
  };

  if (shortcut && shortcut !== appliedShortcut) {
    setAppliedShortcut(shortcut);
    const { action } = shortcut;
    setCategory(action === "attack" || action === "unarmed" ? "Attacks" : "Spells");
    chooseAction(action);
  }

  const moveTo = async (zoneId: string) => {
    if (await onAction({ kind: "move", turnId: turn.id, zoneId, expectedMovementSpent: turn.movementSpent ?? 0 })) {
      setDestination((previous) => previous === zoneId ? "" : previous);
    }
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!usesTargetForm || disabled || actionHint) return;
    if (groupSpell) {
      if (groupReady) onAction({
             kind: "multi-spell", turnId: turn.id, spell: groupSpell.key, targetIds: groupTargets, slotLevel, zoneId: origin?.id, metamagic, heightenedTargetId,
             familiarId: familiar?.id,
            repellingBeams: repellingBeams.some(Boolean) ? repellingBeams : undefined,
            carefulIds: metamagic === "careful" ? carefulIds : undefined,
            sizeChange: groupSpell.key === "enlarge_reduce" ? sizeChange : undefined,
          ...(defensiveConfirmation && restorationComponents && { componentsConfirmed: true }),
         ...(groupSpell.key === "blindness_deafness" && { condition }),
         control: groupSpell.key === "divine_word" && outsidersAway ? { kind: "divine_word", awayFromHome: groupTargets } :
           controlCast?.kind === groupSpell.key ? controlCast : undefined,
      });
      return;
    }
    if (areaSpell && origin) {
      if (lightsError || placementIncomplete || (placingIllusion && !illusionDescription.trim())) return;
      onAction({
           kind: "area-spell", turnId: turn.id, spell: areaSpell.key, zoneId: origin.id, slotLevel, metamagic,
           heightenedTargetId, upcastDamageType, companionId: companion?.id,
         ...(defensiveConfirmation && restorationComponents && { componentsConfirmed: true }),
        ...(placingLights && { additionalLightZones }),
         ...(placement && { areaPlacement: placement }),
          ...(sculptedIds.length > 0 && { sculptedIds }),
          ...(metamagic === "careful" && { carefulIds }),
         ...(placingIllusion && { minorIllusion: { kind: illusionKind, description: illusionDescription } }),
          ...((placingGuardians || prismaticWall) && {
            ...(placingGuardians && { guardianDamageType }), exemptIds: visibleForGuardians.filter(({ id }) => guardianExemptions.includes(id)).map(({ id }) => id),
         }),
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
      ? { kind: "stabilize", turnId: turn.id, targetId: target.id, useGuidance }
      : spell
         ? { kind: "spell", turnId: turn.id, spell: spell.key, targetId: target.id, slotLevel, metamagic, restoreCondition, energyType,
           familiarId: familiar?.id,
          greaterRestoration, ...((greaterRestoration || spell.key === "true_seeing" || defensiveConfirmation) &&
            restorationComponents && { componentsConfirmed: true }),
          ...(spell.key === "enlarge_reduce" && { sizeChange }), control: controlCast?.kind === spell.key ? controlCast : undefined }
       : { kind: "attack", turnId: turn.id, targetId: target.id, monkStrike, thrown, volleyZoneId, whirlwind, naturalAttack, approach,
         frenzy: frenzy ? true : undefined, offhand: offhand ? true : undefined,
         reckless: reckless && canBeReckless && !turn.weaponAttacks && !turn.frenzyAttacked });
  };

  const partyStatus = actor && <CombatPartyStatus combat={liveCombat} hero={actor} characterLabel={characterLabel}
    targeting={usesTargetForm && !areaSpell && !groupedTarget && !selfSpell && !setupDisabled && !incapacitatingCondition && !rageThroughSurprise
      ? { options: targetOptions, selectedId, choose: chooseTarget } : undefined} />;

  const guidanceChoice = guidanceId && (
    <label>
      <input type="checkbox" checked={useGuidance} disabled={disabled}
        onChange={(event) => setSelectedGuidance(event.target.checked ? guidanceId : undefined)} />
      {" "}Add Guidance (1d4) to my next ability check
    </label>
  );
  if (incapacitatingCondition) {
    return (
      <div className="combat-actions">
         {partyStatus}
         <p className="small">{actor?.spellConditions?.some(({ spell }) => spell === "maze") ?
           "You are trapped in Maze. Spend your action to make a DC 20 Intelligence check." : `You are ${incapacitatingCondition} and cannot act.`}</p>
         {rollResult}
         {actor?.spellConditions?.some(({ spell }) => spell === "maze") && <>
           {guidanceChoice}
           <button className="primary-button" type="button" disabled={disabled || !actionAvailable}
             onClick={() => onAction({ kind: "escape-maze", turnId: turn.id, useGuidance })}>Try to escape the maze</button>
         </>}
        <button className="ghost-button" type="button" disabled={disabled}
          onClick={() => onAction({ kind: "end-turn", turnId: turn.id })}>
          End turn
        </button>
        {actionErrorNotice}
      </div>
    );
  }

  const control = turn.control;
  if (actor && (control?.kind === "command" || (control?.kind === "confusion" && control.roll < 9)) && !turn.pendingAttack) {
    const directions = encounterDestinations(combat, actor).filter(({ moveCost, movement }) => moveCost <= movement);
    const forcedTarget = control.kind === "confusion" && combat.combatants.find(({ id }) => id === control.targetId);
    const required = requiredControlAction(combat, actor);
    return <div className="combat-actions">
      <h2>{control.kind === "command" ? `Command: ${control.word}` : `Confusion: rolled ${control.roll}`}</h2>
      {control.kind === "command" && control.word === "drop" && <p>Drop what you are holding, then end your turn.</p>}
       {directions.map(({ zoneId, name, jumping }) => <button key={zoneId} type="button" className="ghost-button" disabled={disabled}
         onClick={() => moveTo(zoneId)}>{jumping ? "Jump" : "Move"} to {name}</button>)}
      {forcedTarget && !turn.action && isCombatTarget(forcedTarget) && <button type="button" className="ghost-button" disabled={disabled}
        onClick={() => onAction({ kind: "attack", turnId: turn.id, targetId: forcedTarget.id })}>Make one melee attack against {forcedTarget.name}</button>}
      {rollResult}
      <button type="button" className="ghost-button" disabled={disabled || Boolean(required)}
        onClick={() => onAction({ kind: "end-turn", turnId: turn.id })}>End turn</button>
    </div>;
  }

  const canUseRelentless = character.className === "barbarian" && character.level >= 11;
  const pounceTarget = turn.pounceTargetId && combat.combatants.find(({ id }) => id === turn.pounceTargetId);
  const canFrenzy = isBerserker(character) && !actor?.wildShape;
  const startRage = () => {
    onAction({ kind: "rage", turnId: turn.id, ...(canUseRelentless && { relentless }), ...(canFrenzy && { frenzy: enterFrenzy }) });
    setEnterFrenzy(false);
  };
  const frenzyChoice = canFrenzy && !actor?.rage && <label className="small">
    <input type="checkbox" checked={enterFrenzy} disabled={disabled || bonusUsed || !rageRemaining}
      onChange={event => setEnterFrenzy(event.target.checked)} />
    Frenzy · bonus melee attack from next turn. {supplies.exhaustion === 5 ? "You die when Rage ends." :
      `Exhaustion rises to ${(supplies.exhaustion ?? 0) + 1} when Rage ends.`}
  </label>;
  const relentlessChoice = canUseRelentless && !actor?.rage && <label className="small">
    <input type="checkbox" checked={relentless} disabled={disabled || bonusUsed || !rageRemaining}
      onChange={event => setRelentless(event.target.checked)} />
    Attempt Relentless Rage automatically this rage (next DC {relentlessRageDC(supplies.relentlessRageAttempts)})
  </label>;
  if (rageThroughSurprise) {
    return (
      <div className="combat-actions">
        {partyStatus}
        <p className="small">You are surprised. Use your bonus action to Rage and take the rest of your turn, or skip it.</p>
        {frenzyChoice}
        {relentlessChoice}
        {rollResult}
        <div className="combat-action-buttons">
          <button className="primary-button" type="button" disabled={disabled}
            onClick={startRage}>
            Rage and act
          </button>
          <button className="ghost-button" type="button" disabled={disabled}
            onClick={() => onAction({ kind: "end-turn", turnId: turn.id })}>
            Skip turn
          </button>
        </div>
        {actionErrorNotice}
      </div>
    );
  }

  const secondWind = <DescribedAction helpName="Second Wind" description={classAbilityHelp.secondWind(character.level)}
    disabled={disabled || bonusUsed || !injured || supplies.secondWindSpent} onClick={() => onAction({ kind: "second-wind", turnId: turn.id })}>
    <ActionIcon kind="heal" />{supplies.secondWindSpent ? "Second Wind (rest to restore)" : "Second Wind (bonus action)"}
  </DescribedAction>;
  const rageAction = <DescribedAction helpName={actor?.rage ? "End Rage" : "Rage"}
    description={actor?.rage ? "End your rage and its bonuses early as a bonus action." : classAbilityHelp.rage(character.level)}
    disabled={disabled || bonusUsed || (!actor?.rage && rageRemaining === 0)}
    onClick={actor?.rage ? () => onAction({ kind: "end-rage", turnId: turn.id }) : startRage}>
    {actor?.rage ? "End Rage (bonus action)" : `Rage (bonus action · ${Number.isFinite(rageRemaining) ? rageRemaining : "unlimited"} left)`}
  </DescribedAction>;
  const hasSpellActions = knownSpells.length > 0 || hasSustainedSpells || hasBattlefieldSpells || hasFormSpell ||
    activeFormSpell || canUseWish || Boolean(actor?.concentration?.sustained) || (focused && canCastRevivify);
  const focusedLabels: Partial<Record<(typeof categories)[number], string>> = {
    Attacks: "Attack", Spells: "Cast a spell", "Defense & movement": zone ? "Movement" : "Defend",
  };
  const showEscape = category === "Defense & movement" || !showAdvanced;
  const showActionPicker = !support && (showAdvanced || category !== "Attacks" || martialArts || choice !== "attack");
  const rosterAttack = !support && !showActionPicker && actor && !blockedTargets.length && hasTargetInRange &&
    targetOptions.every(({ candidate }) => canLocateCombatant(combat, actor, candidate));
  const weaponIcon = weaponSymbol(weapon);
  const icons: Record<(typeof categories)[number], ActionSymbol> = {
    Attacks: weaponIcon, Spells: "magic", "Defense & movement": "shield", "Bonus actions": "lightning",
    "Class abilities": "radiant", "Heal & aid": "heal",
  };
  const spellIcon = spell ? spellSymbol(spell) : "magic";
  const actionName = spell?.name ?? (stabilize ? "Stabilize" : help ? "Help" : shove ? "Shove" : grapple ? "Grapple" : weapon.name);
  const actionIcon = spell ? spellIcon : stabilize || help ? "heal" : shove || grapple ? "target" : weaponIcon;
  const alliesInArea = actor && areaSpell && origin && !groupSpell && !showAreaZones &&
    (areaSpell.damage || areaSpell.damageType || areaSpell.resolution === "save")
    ? areaTargets.filter(candidate => partySide(candidate) && !sculptedIds.includes(candidate.id) &&
        (candidate.id === actor.id || canLocateCombatant(combat, actor, candidate)))
    : [];
  const usesSpellSlot = Boolean(spell && spell.level > 0 && !arcanum && !atWill);
  const slotInCastingOptions = !showAdvanced && usesSpellSlot && (slots.length > 1 || (noSlot && slots.length > 0));
  const hasCastingModifiers = metamagicOptions.length > 0 || familiars.length > 0;
  const spellSlotPicker = usesSpellSlot && <label className="field">
    <span>Spell slot</span>
    <select disabled={setupDisabled || !slots.length} value={slotLevel ?? ""} onChange={(event) => {
      const level = Number(event.target.value);
      setChosenSlot(level);
      if (groupSpell) setGroupSelections((previous) => previous.slice(0, spellTargetCount(groupSpell, character.level, level)));
    }}>
      {noSlot && <option value="">{slots.length ? "Choose a spell slot" : "No remaining slots"}</option>}
      {slots.map((level) => <option key={level} value={level}>Level {level} ({remainingSlots(character, level)} left)</option>)}
    </select>
  </label>;
  const castingModifiers = <>
    {spell && familiars.length > 0 && <label className="field">
      <span>Deliver touch spell</span>
      <select value={familiar?.id ?? ""} disabled={setupDisabled} onChange={(event) => {
        const id = event.target.value;
        setFamiliarChoice(id ? { turnId: turn.id, spell: spell.key, id } : undefined);
      }}>
        <option value="">Touch the target yourself</option>
        {familiars.map(({ id, name }) => <option key={id} value={id}>{name} (uses its reaction)</option>)}
      </select>
    </label>}
    {baseSpell && metamagicOptions.length > 0 && <label className="field">
      <span>Metamagic</span>
      <select value={metamagic ?? ""} disabled={setupDisabled} onChange={(event) => {
        const option = MetamagicSchema.safeParse(event.target.value).data;
        setMetamagic(option ? { turnId: turn.id, spell: baseSpell.key, option } : undefined);
      }}>
        <option value="">None</option>
        {metamagicOptions.map(option => <option key={option} value={option} disabled={!canUseMetamagic(character, baseSpell, option)}>
          {METAMAGIC[option].name} ({option === "twinned" ? "points by slot level" : `${METAMAGIC[option].cost} ${METAMAGIC[option].cost === 1 ? "point" : "points"}`})
        </option>)}
      </select>
    </label>}
  </>;

  const actionHint = planIssue || spellBlocker || (!budget.ok && budget.error) ||
    (spell && needsControlChoice(spell.key) && controlCast?.kind !== spell.key && "Choose the spell effect.") ||
    (noSlot && (slots.length ? "Choose a spell slot." : "No slots left. Try a cantrip or a weapon.")) ||
    (spell && actor?.rage && "You can’t cast while raging.") ||
    (handsBlocked && (ammo?.error || "You need a free hand.")) ||
    groupError ||
    (placementIncomplete && "Finish placing the effect.") || lightsError ||
    (placingIllusion && !illusionDescription.trim() && "Describe the illusion.") ||
    (missingConfirmation && "Confirm your choices above.") ||
    ((carefulIncomplete || heightenedIncomplete) && "Finish choosing metamagic targets.") ||
    (!groupSpell && !target && !origin && (areaSpell ? "Choose the area of effect." :
      !hasTargetInRange && zone ? "Move closer or choose a ranged action." : "Select a target in range."));
  return (
     <form className="combat-actions combat-turn-panel" data-focused={focused || undefined}
       onSubmit={submit} aria-label={planning ? "Turn plan" : "Combat actions"}>
      <div className="combat-turn-content">
      <header className="combat-action-status">
        <div>
           <p className="eyebrow">{planning ? "Draft · Only you can see this" : `Round ${combat.round}`}</p>
           <h2 tabIndex={-1}>{planning ? "Plan your turn" : "Combat actions"}</h2>
           {planning && <p className="muted small">Choose an action and target. Confirm on your turn.</p>}
           {!planning && hasPlan && <p className="muted small">Your draft carried over. Review it before confirming an action.</p>}
          {character.className === "monk" && character.level >= 2 && <p className="muted small">Ki {ki}/{character.level}</p>}
        </div>
      </header>
      {partyStatus}
      <div className="combat-choices">
      {turn.control?.kind === "curse" && <p className="small">Bestow Curse: you lose your action this turn. You can still move.</p>}
      <SummonCombatPanel character={character} combat={combat} disabled={disabled || Boolean(turn.control?.kind === "curse")} onAction={onAction} />
      <dl className="combat-turn-budget" aria-label="Turn budget" aria-live="polite" aria-atomic="true">
        <div data-spent={Boolean(turn.action && attacksLeft <= 0 && !(turn.volley && volleyCenters.length) && !(turn.whirlwind && whirlwindTargets.length))}>
          <dt>Action</dt>
          <dd>{turn.whirlwind && whirlwindTargets.length ? "Whirlwind in progress" :
            turn.volley && volleyCenters.length ? "Volley in progress" : actionStatus(turn.action, attacksLeft)}</dd>
        </div>
         {(showAdvanced || hasBonusOptions || ["fighter", "barbarian", "bard"].includes(character.className)) &&
         <div data-spent={Boolean(bonusUsed && turn.flurryStrikes !== 1)}>
          <dt>Bonus action</dt>
          <dd>{turn.flurryStrikes === 1 ? "1 Flurry strike left" : bonusUsed ? "Spent" : "Available"}</dd>
         </div>}
         {(showAdvanced || zone) && <div data-spent={Boolean(zone && !movement)}>
          <dt>Movement</dt>
          <dd>{zone ? `${movement} ft left` : "No map"}</dd>
         </div>}
         {turn.actionSurged && (
          <div data-spent={Boolean(turn.surgeAction && surgeAttacksLeft <= 0)}>
            <dt>Action Surge</dt>
            <dd>{actionStatus(turn.surgeAction, surgeAttacksLeft)}</dd>
          </div>
        )}
        {turn.hasted && <div data-spent={!hasteAction}><dt>Haste</dt><dd>{hasteAction ? "Extra action ready" : "Spent"}</dd></div>}
      </dl>
      <div className="combat-categories" role="group" aria-label="Action category">
          {categories.filter((item) => allActions || item === category ||
            (item === "Spells" ? hasSpellActions : quickCategories.includes(item) || (!planning && item === "Heal & aid"))).map((item) => (
          <button key={item} type="button" className="ghost-button"
            id={item === "Defense & movement" ? movementCategoryId : undefined}
            aria-pressed={category === item} onClick={() => selectCategory(item)}>
            <ActionIcon kind={icons[item]} />{(!showAdvanced && focusedLabels[item]) || item}
          </button>
        ))}
          {(!planning || focused) && <button type="button" className="ghost-button" aria-expanded={allActions}
            onClick={() => setAllActions((shown) => !shown)}>
            {allActions ? "Fewer actions" : focused ? "More actions" : "All actions"}
          </button>}
      </div>
      <label className="field combat-category-picker">
        <span>Action category</span>
        <select id={categoryPickerId} value={category} onChange={(event) => {
          const selected = categories.find((item) => item === event.target.value);
          if (selected) selectCategory(selected);
        }}>
          {quickCategories.filter((item) => item !== "Spells" || knownSpells.length > 0 || category === item).map((item) => <option key={item}>{item}</option>)}
           {!planning && <optgroup label="All actions">
            {!knownSpells.length && category !== "Spells" && <option>Spells</option>}
            {categories.slice(3).map((item) => <option key={item}>{item}</option>)}
           </optgroup>}
        </select>
      </label>
       {!showAdvanced && !planning && !classCategory && !bonusCategory && !support && !bonusUsed && <>
         {character.className === "fighter" && injured && !supplies.secondWindSpent && secondWind}
         {character.className === "barbarian" && !actor?.rage && rageRemaining > 0 && (
           frenzyChoice || relentlessChoice
             ? <button type="button" className="ghost-button" onClick={() => selectCategory("Class abilities")}>Rage options</button>
             : rageAction
         )}
       </>}
        {!planning && actionAvailable && actor && !actor.wildShape && !supportMenu &&
          combat?.layout?.tasks?.some(t=>combat.layout?.mission?.taskIds.includes(t.id) &&
            !t.completed && t.zoneId===actor.zoneId && taskInTime(combat,t.id)) &&
          <button type="button" className="ghost-button" onClick={()=>selectCategory("Heal & aid")}>
            {combat.layout.mission?.goal} · Round {combat.round}/{combat.layout.mission?.byRound}
          </button>}
       {!planning && !support && dying.length > 0 && (
         <button type="button" className="ghost-button" onClick={() => selectCategory("Heal & aid")}>
           Dying: {dying.map(ally => ally.life?.status==="dying" && ally.life.failures===2
             ? `${ally.name} (one failure from death)` : ally.name).join(", ")} · {allies.length ? "Medicine or healing" : "See aid options"}
         </button>
       )}
       {support && !supportMenu && <button type="button" className="ghost-button"
         onClick={() => selectCategory("Heal & aid")}>Back to aid options</button>}
       {supportMenu && <section className="combat-aid" aria-label="Aid options">
         <p className="small">Healing restores HP. Stabilizing stops death saves but leaves the hero unconscious at 0 HP.</p>
         {allies.map(ally => <button key={ally.id} type="button" className="ghost-button"
           disabled={disabled || !actionAvailable} onClick={() => chooseAction("stabilize", ally.id)}>
           Stabilize {ally.name} · Medicine DC 10 (action)
         </button>)}
         {!allies.length && <p className="muted small">Medicine and healer’s kits need a dying ally within 5 feet.</p>}
         {dying.length > allies.length && <>
           <p className="small">{dying.filter(c => !allies.includes(c)).map(c => c.name).join(", ")} · Out of reach for Medicine. Move closer or try a ranged healing spell.</p>
           {zone && <button type="button" className="ghost-button" disabled={setupDisabled} onClick={openMovement}>Open movement</button>}
         </>}
         {knownSpells.filter(candidate => candidate.key !== "mass_heal" && isAidSpell(candidate)).map(candidate => {
           const cost = spendCombatAction(turn, candidate);
           const needsSlot = candidate.level > 0 && !invocationSpells.includes(candidate);
           const blocker = actor?.rage ? "Raging" : blockedSpells.includes(candidate) ? "Silenced"
             : !cost.ok ? cost.error : needsSlot && !combatSpellSlotLevels(character, candidate).length ? "No slots left"
             : candidate.resolution === "stabilize" && !dying.length ? "No dying allies" : spellSetupProblem(candidate);
           return <button key={candidate.key} type="button" className="ghost-button"
             disabled={disabled || Boolean(blocker)} onClick={() => selectCategory("Spells", candidate.key)}>
             {candidate.name} · {blocker ?? `${candidate.range} (${candidate.castingTime})`}
           </button>;
         })}
         <button type="button" className="ghost-button" disabled={disabled || !actionAvailable || !actor || !nearbyEnemies(combat, actor).length}
           onClick={() => chooseAction("help")}>Help an attack · Distract an enemy (action)</button>
         <p className="small muted">Distract an enemy within 5 feet. The next ally to attack it before your next turn gets advantage.</p>
       </section>}
       {bonusCategory && (
        <p className="small muted combat-bonus-hint">
          {turn.flurryStrikes === 1 ? "Finish Flurry of Blows without spending another bonus action."
            : bonusUsed ? "Your bonus action has been spent this turn."
            : hasBonusOptions ? "Bonus actions are separate from your regular action. Choose one this turn."
              : "Your character has no bonus actions here. You can still take a regular action."}
        </p>
      )}
       {bonusCategory && markedChoice && (
         <div className="combat-action-buttons">
           <label className="field">
             <span>Move Hunter's Mark to</span>
             <select value={markedChoice.id} disabled={disabled || bonusUsed} onChange={(event) => setMarkTarget(event.target.value)}>
               {markTargets.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
             </select>
           </label>
           <button className="ghost-button" type="button" disabled={disabled || bonusUsed}
             onClick={() => onAction({ kind: "retarget-hunters-mark", turnId: turn.id, targetId: markedChoice.id })}>Move mark</button>
         </div>
       )}
       {(bonusCategory || classCategory) && (
        <FlexibleCastingControls character={character} disabled={disabled || Boolean(bonusUsed)}
          onConvert={(conversion) => onAction({ kind: "flexible-casting", turnId: turn.id, conversion })} />
      )}
      {category !== "Spells" && category !== "Class abilities" && (!bonusCategory || bonusHide) && guidanceChoice}
         {category === "Attacks" && whirlwindAvailable && (
          <div className="combat-action-fields">
            <label className="small">
              <input type="checkbox" checked={Boolean(whirlwind)} disabled={disabled || (!whirlwind && !whirlwindTargets.length)}
                onChange={event => setWhirlwindChoice({ turnId: turn.id, enabled: event.target.checked })} />
              Whirlwind Attack · one melee attack per enemy within 5 ft
            </label>
            <p className="small">Replaces the Attack action. Roll separately from this position. Eligible enemies: {whirlwindTargets.length}.</p>
          </div>
        )}
        {category === "Attacks" && volleyAvailable && (volleyCenters.length > 0 || turn.volley || volleyZoneId) && (
          <div className="combat-action-fields">
            <label className="field">
              <span>Hunter Multiattack</span>
              <select value={volleyZoneId ?? ""} disabled={disabled}
                onChange={event => setVolleyChoice({ turnId: turn.id, zoneId: event.target.value })}>
                <option value="">Normal attack</option>
                {volleyCenters.map(zone => <option key={zone.id} value={zone.id}>Volley · {zone.name}</option>)}
                {volleyZoneId && !volleyCenters.length && <option value={volleyZoneId}>Volley · no targets left</option>}
              </select>
            </label>
            <p className="small">Volley replaces the Attack action. Roll once per enemy within 10 ft of the center, spending one projectile per shot.</p>
            {turn.volley && <p className="small">Volley targets attacked: {turn.volley.targetIds.length}</p>}
          </div>
        )}
         {(category === "Attacks" || bonusCategory) && pounceTarget && spendWildShapePounce(combat, pounceTarget).ok &&
           <button type="button" className="ghost-button" disabled={disabled}
             onClick={() => onAction({ kind: "attack", turnId: turn.id, targetId: pounceTarget.id, pounce: true })}>
             Pounce: bite {pounceTarget.name} · bonus action
           </button>}
          {showAdvanced && category === "Attacks" && actor && !actor.wildShape && supplies.equipment?.startingKit &&
          <details className="combat-action-fields" onToggle={event => setShowWeapons(event.currentTarget.open)}>
            <summary>Change weapons · {turn.objectInteractionUsed ? "free interaction used" : "free interaction available"}</summary>
            {showWeapons && <>
              <p className="small">Draw or stow once for free each turn. A second interaction costs an action.</p>
              {(actor.shillelagh || actor.sacredWeapon) && <p className="small">Putting away an imbued weapon ends its effect.</p>}
              {(["weapon", "offhand"] as const).map(hand => {
                const gear = supplies.equipment!;
                const current = gear[hand];
                const options = gear.items.filter(isGearWeapon).filter(item => item !== current &&
                  (hand === "weapon" || isLightMeleeWeapon(item)));
                if (hand === "offhand" && !current && (gear.shield || !gear.weapon || !isLightMeleeWeapon(gear.weapon) || !options.length)) return null;
                return <div key={hand}>
                  <strong>{hand === "weapon" ? "Main hand" : "Offhand"}</strong>
                  <div className="combat-action-buttons">
                    {[...options, ...(current && (throwableWeapon(character, actor, hand === "offhand")?.remaining ?? 1) > 0 ? [null] : [])].map(item => {
                      const normal = changeCombatWeapon(combat, character, hand, item);
                      const fast = isThief(character) && changeCombatWeapon(combat, character, hand, item, true);
                      if (!normal.ok && (!fast || !fast.ok)) return <span className="small muted" key={item ?? "stow"}>{item ? gearName(item) : "Stow"}: {normal.error}</span>;
                      return [normal, fast].map(result => result && result.ok && <button type="button"
                        key={`${item}-${result === fast}`} className="ghost-button" disabled={disabled}
                        onClick={() => void onAction({ kind: "change-weapon", turnId: turn.id, revision: supplies.revision,
                          hand, item, spendAction: result.spendAction, fastHands: result === fast ? true : undefined })}>
                        {result.label} · {result === fast ? "Fast Hands (bonus action)" : result.spendAction ? "action" : "free"}
                      </button>);
                    })}
                  </div>
                </div>;
              })}
            </>}
          </details>}
          {showAdvanced && category === "Attacks" && !actor?.wildShape && supplies.equipment && versatileDamage(actor?.pactWeapon ?? supplies.equipment.weapon) &&
           !supplies.equipment.shield && !supplies.equipment.offhand && (
           <button type="button" className="ghost-button" disabled={disabled || Boolean(actor?.pactWeapon && actor.antimagicSuppressed) ||
             Boolean(heldTarget && !(actor?.pactWeaponTwoHanded ?? supplies.equipment.twoHandedGrip))}
             onClick={() => void onAction({ kind: "change-grip", turnId: turn.id, revision: supplies.revision,
               twoHanded: !(actor?.pactWeaponTwoHanded ?? supplies.equipment?.twoHandedGrip) })}>
             {(actor?.pactWeaponTwoHanded ?? supplies.equipment.twoHandedGrip) ? "Switch to one hand" : "Use both hands"} · no action
          </button>
        )}
         {showAdvanced && category === "Attacks" && <details className="combat-action-fields">
         <summary>Ready a weapon attack</summary>
         {actor?.readiedAttack && <p className="small">Waiting for: {actor.readiedAttack.trigger}</p>}
          {readyTriggerField}
         <button type="button" className="ghost-button"
            disabled={readyDisabled || !readyPreparation.trigger}
            onClick={() => void onAction({ kind: "ready-attack", turnId: turn.id, ...readyPreparation })}>
           Ready attack
         </button>
        </details>}
          {showAdvanced && !planning && category === "Spells" && spell && !atWill && ReadiedSpellKeySchema.safeParse(spell.key).success &&
          <details className="combat-action-fields">
            <summary>Ready selected spell</summary>
              <p className="small">Cast {spell.name} now and hold it with concentration. Choose {spellUsesZones(spell) ? "a zone"
                : spell.group ? "targets" : "a target"} when you release it.</p>
             {metamagic && !readyMetamagic && <p className="small">Choose Distant, Subtle, or Extended Spell where supported, or Ready without Metamagic.</p>}
            {readyTriggerField}
            <button type="button" className="ghost-button"
               disabled={readyDisabled || Boolean(actor?.rage) || !readyPreparation.trigger || Boolean(spellBlocker) ||
                 (spell.level > 0 && !slotLevel) || Boolean(metamagic && (!baseSpell || !readyMetamagic ||
                   !readyMetamagicSpell(character, baseSpell, readyMetamagic)))}
              onClick={() => {
                const key = ReadiedSpellKeySchema.parse(spell.key);
                 void onAction({ kind: "ready-spell", turnId: turn.id, ...readyPreparation, spell: key, slotLevel, metamagic: readyMetamagic });
              }}>
              Ready {spell.name}
            </button>
          </details>}
      {supportMenu && illusions.map(({ illusion, investigate, touch }) => (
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
      {supportMenu && actor && attachedStirgesInReach(combat, actor).map(({ id, name }) => (
        <button className="ghost-button" type="button" key={id} disabled={disabled || !actionAvailable}
          onClick={() => onAction({ kind: "detach-stirge", turnId: turn.id, targetId: id })}>
          Detach {name} (action)
        </button>
      ))}
      {supportMenu && actor && venomSleepTargets(combat, actor).map(({ id, name }) => (
        <button className="ghost-button" type="button" key={id} disabled={disabled || !actionAvailable}
          onClick={() => onAction({ kind: "wake-venom", turnId: turn.id, targetId: id })}>
          Wake {name} (action)
        </button>
      ))}
      {actor?.spellConditions?.some(({ spell }) => spell === "entangle") && (
        <button className="ghost-button" type="button" disabled={disabled || !actionAvailable}
          onClick={() => onAction({ kind: "escape-entangle", turnId: turn.id, useGuidance })}>
          Escape Entangle (action)
        </button>
      )}
      {blockedSpells.length > 0 && (category === "Spells" || bonusCategory) && (
        <p className="combat-condition-note small"><strong>Silenced:</strong> Spells that need spoken words can’t be cast here.</p>
      )}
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
      {(category === "Spells" || bonusCategory) && actor?.concentration?.dancingLights && (
        <DancingLightsMovement
          key={JSON.stringify([actor.concentration.id, actor.concentration.dancingLights])}
          actor={actor} combat={combat} positions={actor.concentration.dancingLights} disabled={Boolean(disabled || bonusUsed)}
          onMove={(zoneIds) => onAction({ kind: "move-dancing-lights", turnId: turn.id, zoneIds })}
        />
      )}
      {category === "Attacks" && actor && character.lineage?.key === "dragonborn" && (
        <BreathWeaponControl combat={combat} actor={actor} character={character} disabled={disabled || !actionAvailable}
          onBreathe={(aim) => onAction({ kind: "breath-weapon", turnId: turn.id, aim })} />
      )}
      {category === "Attacks" && heldTarget && !actor?.wildShape && !actor?.pinning && character.feats.includes("grappler") && (
        <DescribedAction description="Contest Athletics to restrain both of you until the grapple ends."
          disabled={disabled || !actionAvailable}
          onClick={() => onAction({ kind: "pin", turnId: turn.id, targetId: heldTarget.id, useGuidance })}>
          Pin {heldTarget.name} (action)
        </DescribedAction>
      )}
      {category === "Attacks" && heldTarget && (
        <button className="ghost-button" type="button" disabled={disabled}
          onClick={() => onAction({ kind: "release-grapple", turnId: turn.id, targetId: heldTarget.id })}>
          Release {heldTarget.name}
        </button>
      )}
       {showEscape && actor && netTargets(combat, actor).filter(({ id }) =>
         category === "Defense & movement" || id === actor.id).map((victim) => (
        <div className="combat-action-buttons" key={victim.id}>
          <span className="small">{victim.name} · Restrained by net ({victim.net?.hp}/5 HP)</span>
          <button type="button" className="ghost-button" disabled={disabled || !actionAvailable}
            onClick={() => onAction({ kind: "free-net", method: "strength", turnId: turn.id, targetId: victim.id })}>
            Free with Strength · DC 10 (action)
          </button>
          {equippedWeapon.damageType === "slashing" && <button type="button" className="ghost-button"
            disabled={disabled || !spendWeaponAttack(turn, character).ok}
            onClick={() => onAction({ kind: "free-net", method: "cut", turnId: turn.id, targetId: victim.id })}>
            Cut net · AC 10 (attack)
          </button>}
        </div>
      ))}
       {showEscape && swallower && actor && <div className="combat-action-buttons">
        <span className="small">Swallowed by {swallower.name}</span>
        {swallower.hp === 0 && <button type="button" className="ghost-button" disabled={disabled || remainingMovement(combat, actor) < 5}
          onClick={() => onAction({ kind: "exit-swallowed", turnId: turn.id })}>Climb out · 5 ft, exit prone</button>}
      </div>}
       {showEscape && monsterGrapple && !monsterGrapple.swallowed && (
        <div className="combat-action-buttons">
          <span className="small">{monsterGrapple.engulfed ? "Escape Engulf" : "Escape grapple"} · uses an action</span>
          <button className="ghost-button" type="button" disabled={disabled || !actionAvailable}
            onClick={() => onAction({ kind: "escape-grapple", turnId: turn.id, skill: "athletics", useGuidance })}>
            {monsterGrapple.engulfed ? "Roll Strength" : "Roll Athletics"}
          </button>
          {!monsterGrapple.engulfed && <button className="ghost-button" type="button" disabled={disabled || !actionAvailable}
            onClick={() => onAction({ kind: "escape-grapple", turnId: turn.id, skill: "acrobatics", useGuidance })}>
            Roll Acrobatics
          </button>}
        </div>
      )}
      {supportMenu && canUsePotions && (supplies.healingPotions > 0 || potions.length > 0) &&
        recipients.some(({ id }) => id !== actor?.id) && (
        <label className="field"><span>Potion recipient · within 5 feet</span>
          <select value={potionAlly?.id ?? ""} onChange={(event) => setPotionTarget(event.target.value)}>
            <option value="" disabled={!canDrink}>{canDrink ? "Myself" : "Choose an injured ally"}</option>
            {recipients.filter(({ id }) => id !== actor?.id).map(({ id, name, hp, maxHp }) =>
              <option key={id} value={id}>{name} · {hp}/{maxHp} HP</option>)}
          </select>
        </label>
      )}
      {supportMenu && canUsePotions && supplies.healingPotions > 0 && (
        <DescribedAction description="Restore 2d4 + 2 HP."
          disabled={disabled || !actionAvailable || (!potionAlly && !canDrink)}
          onClick={() => onAction({ kind: "drink-potion", targetId: potionAlly?.id, turnId: turn.id })}>
          {potionAlly ? `Give potion to ${potionAlly.name}` : "Drink potion"} (action)
        </DescribedAction>
      )}
      {supportMenu && canUsePotions && potions.map(({ tier, name, dice, bonus, quantity }) => (
        <DescribedAction key={tier} description={`Restore ${dice}d4 + ${bonus} HP. ${quantity} left.`}
          disabled={disabled || !actionAvailable || (!potionAlly && !canDrink)}
          onClick={() => onAction({ kind: "drink-potion", tier, targetId: potionAlly?.id, turnId: turn.id })}>
          {potionAlly ? `Give ${name} to ${potionAlly.name}` : `Drink ${name}`} (action)
        </DescribedAction>
      ))}
       {(supportMenu || (bonusCategory && isThief(character))) && actor && !actor.wildShape &&
         combat?.layout?.tasks?.filter(task => !task.completed && task.zoneId === actor.zoneId && taskInTime(combat,task.id)).map(task => {
           const toolsNeeded = (task.kind === "lock" || task.kind === "trap") &&
             !supplies.inventory?.some(stack => stack.item === THIEVES_TOOLS && stack.quantity > 0);
           return <DescribedAction key={task.id} description={toolsNeeded ? "Requires thieves’ tools." : bonusCategory ? "Fast Hands · bonus action" : "Action"}
             disabled={disabled || toolsNeeded || (bonusCategory ? bonusUsed : !actionAvailable)}
             onClick={() => onAction({ kind: "encounter-task", taskId: task.id, turnId: turn.id, ...(bonusCategory && { fastHands: true }) })}>
             {ENCOUNTER_TASK_LABELS[task.kind]}: {task.name}
           </DescribedAction>;
         })}
       {(supportMenu || bonusCategory) && isThief(character) && !actor?.wildShape &&
        remainingKitUses(supplies.inventory) > 0 && allies.map(ally => (
          <button key={ally.id} type="button" className="ghost-button" disabled={disabled || bonusUsed}
            onClick={() => onAction({ kind: "stabilize", turnId: turn.id, targetId: ally.id, useKit: true, fastHands: true })}>
            Fast Hands · Use healer’s kit on {ally.name} (bonus action)
          </button>
        ))}
      {supportMenu && !actor?.wildShape && remainingKitUses(supplies.inventory) > 0 && allies.map((ally) => (
        <DescribedAction key={ally.id} description={`Stabilize without a Medicine check. ${remainingKitUses(supplies.inventory)} uses left.`}
          disabled={disabled || !actionAvailable} onClick={() => onAction({ kind: "stabilize", turnId: turn.id, targetId: ally.id, useKit: true })}>
          Use healer’s kit on {ally.name} (action)
        </DescribedAction>
      ))}
       {actor?.spellConditions?.some(({ spell }) => spell === "web") && !hasFreedomOfMovement(actor) && (
        <button className="ghost-button" type="button" disabled={disabled || !actionAvailable}
          onClick={() => onAction({ kind: "escape-web", turnId: turn.id, useGuidance })}>Escape Web (action)</button>
      )}
      {conditions.includes("dancing") && (
        <button className="ghost-button" type="button" disabled={disabled || !actionAvailable}
          onClick={() => onAction({ kind: "escape-dance", turnId: turn.id })}>Try to stop dancing (action)</button>
      )}
      {turn.retching && <p className="combat-condition-note small">Stinking Cloud used your action this turn.</p>}
      {category === "Spells" && moonbeamOptions.length > 0 && (
        <div className="combat-action-buttons">
          <label className="field"><span>Move Moonbeam to</span>
            <select value={moonbeamDestination?.id ?? ""} disabled={disabled || !actionAvailable}
              onChange={(event) => setMoonbeamZone(event.target.value)}>
              <option value="">Choose a zone</option>
              {moonbeamOptions.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
            </select>
          </label>
          <button className="ghost-button" type="button" disabled={disabled || !actionAvailable || !moonbeamDestination}
            onClick={() => moonbeamDestination && onAction({ kind: "move-moonbeam", turnId: turn.id, zoneId: moonbeamDestination.id })}>
            Move Moonbeam (action)
          </button>
        </div>
      )}
      {supportMenu && hasteAction && canUsePotions && supplies.healingPotions > 0 && (
        <button className="ghost-button" type="button" disabled={disabled || !canDrink}
          onClick={() => onAction({ kind: "haste-action", turnId: turn.id, action: "drink-potion" })}>Drink potion (Haste)</button>
      )}
      {category === "Defense & movement" && actor?.mirrorImage && (
        <button className="ghost-button" type="button" disabled={disabled || !actionAvailable}
          onClick={() => onAction({ kind: "dismiss-mirror-image", turnId: turn.id })}>
          Dismiss Mirror Image ({actor.mirrorImage.duplicates} left)
        </button>
      )}
      {(classCategory || bonusCategory) && <>
      {classCategory && bonusHide === "Vanish" && (
        <div className="rule-help-row">
          <p className="small">Find Vanish under Bonus actions or Defense &amp; movement.</p>
          <RuleHelp name="Vanish" description={classAbilityHelp.vanish} />
        </div>
      )}
      {classCategory && bonusHide !== "Vanish" && (cunningAction ? (
        <div className="rule-help-row">
           <p className="small">Find Cunning Action under Bonus actions or Defense &amp; movement.</p>
          <RuleHelp name="Cunning Action" description={classAbilityHelp.cunningAction} />
        </div>
       ) : !clericChanneling && !druidWildShape && !pactBlade && !["fighter", "paladin", "barbarian", "bard", "monk"].includes(character.className) && (
        <p className="small">No class actions available here.</p>
       ))}
        {classCategory && actor && familiarSenseTargets(combat, character).map(familiar =>
          <button type="button" className="ghost-button" key={familiar.id} disabled={disabled}
            onClick={() => onAction({ kind: "familiar-senses", turnId: turn.id, targetId: familiar.id })}>
            See and hear through {familiar.name} · action
          </button>)}
        {classCategory && actor?.gaze?.familiar && <p className="small">Borrowing your familiar’s senses until your next turn.</p>}
        {classCategory && actor && !actor.gaze?.familiar && hasGazeOfTwoMinds(character) && <fieldset className="combat-action-fields">
          <legend>Gaze of Two Minds</legend>
          {actor.gaze ? <>
            <p className="small">Borrowing {combat.combatants.find(target => target.id === actor.gaze?.targetId)?.name ?? "an ally"}’s senses.</p>
            <button type="button" className="ghost-button" disabled={disabled || !linkedGazeTarget(combat, actor) || !spendCombatAction(turn).ok}
              onClick={() => onAction({ kind: "maintain-gaze", turnId: turn.id })}>Maintain link · action</button>
            <button type="button" className="ghost-button" disabled={disabled}
              onClick={() => onAction({ kind: "end-gaze", turnId: turn.id })}>End link</button>
          </> : <>
            <p className="small">Touch a willing humanoid hero to borrow their senses until the end of your next turn.</p>
            {gazeTouchTargets(combat, character).map(target => <button type="button" className="ghost-button" key={target.id} disabled={disabled}
              onClick={() => onAction({ kind: "gaze-of-two-minds", turnId: turn.id, targetId: target.id })}>
              Ask {target.name} · action if accepted
            </button>)}
          </>}
        </fieldset>}
        {classCategory && pactBlade && <fieldset className="combat-action-fields">
         <legend>Pact of the Blade</legend>
          {actor?.pactWeapon && <p className="small">Pact weapon: {gearName(actor.pactWeapon)}</p>}
          {actor?.pactWeaponDrop && <>
            <p className="small">Dropped {gearName(actor.pactWeaponDrop.weapon)} · {
              combat.layout?.zones.find(zone => zone.id === actor.pactWeaponDrop?.zoneId)?.name}</p>
            <button type="button" disabled={disabled || planning || !retrievePact?.ok}
              onClick={() => onAction({ kind: "retrieve-pact-weapon", turnId: turn.id })}>
              Retrieve pact weapon · {retrievePact?.ok && retrievePact.spendAction ? "action" : "object interaction"}
            </button>
            {retrievePact && !retrievePact.ok && !planning && <p className="small">{retrievePact.error}</p>}
          </>}
          {dismissPact && <button type="button" disabled={disabled || planning || !dismissPact.ok}
              onClick={() => onAction({ kind: "dismiss-pact-weapon", turnId: turn.id })}>Dismiss pact weapon</button>
          }
          {!actor?.pactWeapon && (pactChoice ? <>
            <label className="field">Weapon form
             <select value={pactChoice} onChange={event => setPactForm(pactForms.find(form => form === event.target.value))}>
               {pactForms.map(form => <option key={form} value={form}>{gearName(form)}</option>)}
             </select>
           </label>
            <button type="button" disabled={disabled || planning || !conjurePact?.ok}
              onClick={() => onAction({ kind: "conjure-pact-weapon", turnId: turn.id, weapon: pactChoice })}>Conjure pact weapon · action</button>
            {conjurePact && !conjurePact.ok && !planning && <p className="small">{conjurePact.error}</p>}
          </> : <p className="small">Stow your weapons under Attacks to free your main hand.</p>)}
       </fieldset>}
      {druidWildShape && (classCategory || actor?.wildShape) && (
         <WildShapeControls character={character} actor={actor ?? undefined} showTransform={classCategory}
          actionAvailable={!disabled && actionAvailable} bonusAvailable={!disabled && !bonusUsed}
          onTransform={(form) => onAction({ kind: "wild-shape", turnId: turn.id, form })}
          onRevert={() => onAction({ kind: "revert-wild-shape", turnId: turn.id })} />
      )}
       {classCategory && clericChanneling && (
        <DescribedAction helpName="Turn Undead"
          description={`Spend one Channel Divinity use. Undead within 30 ft that can see or hear you make a DC ${spellSaveDC(character)} Wisdom save.${destroyUndead ? ` Undead of CR ${destroyUndead.cr} or lower are destroyed on a failed save.` : ""} Turned undead flee for up to 1 minute or until they take damage.`}
          disabled={disabled || !actionAvailable || channelDivinity === 0}
          onClick={() => onAction({ kind: "turn-undead", turnId: turn.id })}>
          Turn Undead · Channel Divinity ({channelDivinity}/{channelDivinityUses(character.level)})
        </DescribedAction>
       )}
       {actor?.wildShape && ["octopus", "giant_octopus"].includes(actor.wildShape.form) && !actor.wildShape.inkSpent &&
         combat.layout?.zones.some(zone => zone.id === actor.zoneId && zone.underwater) && <div className="combat-action-buttons">
           <button type="button" disabled={disabled || !actionAvailable}
             onClick={() => onAction({ kind: "ink-cloud", turnId: turn.id })}>Ink Cloud · action</button>
           <button type="button" disabled={disabled || !actionAvailable || bonusUsed}
             onClick={() => onAction({ kind: "ink-cloud", turnId: turn.id, dash: true })}>Ink Cloud and Dash · action + bonus</button>
         </div>}
       {actor?.spellConditions?.some(({ spell }) => spell === "black_tentacles") && !hasFreedomOfMovement(actor) &&
         (["str", "dex"] as const).map((ability) => <button key={ability} type="button" className="ghost-button"
           disabled={disabled || !actionAvailable}
           onClick={() => onAction({ kind: "escape-black-tentacles", turnId: turn.id, ability, useGuidance })}>
           Escape Black Tentacles ({ability === "str" ? "Strength" : "Dexterity"}, action)
         </button>)}
       {actor?.timedEffects?.some(({ spell }) => spell === "fire_shield") &&
         <button type="button" className="ghost-button" disabled={disabled || !actionAvailable}
           onClick={() => onAction({ kind: "dismiss-fire-shield", turnId: turn.id })}>Dismiss Fire Shield (action)</button>}
      </>}
       {(classCategory || supportMenu) && hasLifeDomain(character, 2) && <HealingAllocationControl key={`${turn.id}:preserve`}
         combat={combat} source="preserve_life" pool={5 * character.level} disabled={disabled || !actionAvailable || !channelDivinity}
         onChoose={(allocations) => onAction({ kind: "allocate-healing", source: "preserve_life", turnId: turn.id, allocations })} />}
      {(classCategory || bonusCategory) && <>
      {character.className === "monk" && (
        <>
          {classCategory && palm && <>
            <button type="button" className="ghost-button"
              disabled={disabled || !actionAvailable || !!combat.timeStop || !palmTarget?.hp || !isCombatTarget(palmTarget)}
              onClick={() => onAction({ kind: "quivering-palm", id: palm.id, turnId: turn.id, dismiss: false })}>
              Trigger Quivering Palm · {palmTarget?.name ?? "Unavailable"} (action)
            </button>
            <button type="button" className="ghost-button" disabled={disabled}
              onClick={() => onAction({ kind: "quivering-palm", id: palm.id, turnId: turn.id, dismiss: true })}>
              End Quivering Palm harmlessly (no action)
            </button>
          </>}
          {classCategory && isOpenHand(character, 6) && !actor?.wildShape && (
            <button type="button" className="ghost-button" disabled={disabled || !actionAvailable || !injured || supplies.wholenessSpent}
              onClick={() => onAction({ kind: "wholeness-of-body", turnId: turn.id })}>
              Wholeness of Body · {supplies.wholenessSpent ? "long rest to restore" : `${3 * character.level} HP (action)`}
            </button>)}
          {classCategory && actor && !actor.wildShape && character.level >= 7 && stillnessOptions(actor, combat).map(({ key, label }) =>
            <button key={key} type="button" className="ghost-button" disabled={disabled || !actionAvailable}
              onClick={() => onAction({ kind: "stillness-of-mind", turnId: turn.id, effect: key })}>
              Stillness of Mind · End {label} (action)
            </button>)}
          {classCategory && character.level >= 18 && (
            <DescribedAction helpName="Empty Body" description={classAbilityHelp.emptyBody}
              disabled={disabled || !actionAvailable || ki < EMPTY_BODY_KI_COST}
              onClick={() => onAction({ kind: "empty-body", turnId: turn.id })}>
              Empty Body (action · {EMPTY_BODY_KI_COST} ki)
            </DescribedAction>
          )}
          {martialArts && classCategory && (
            <div className="rule-help-row">
              <p className="small">Find Martial Arts{character.level >= 2 && " and Flurry of Blows"} under Bonus actions or Attacks.</p>
              <RuleHelp name="Martial Arts" description={classAbilityHelp.martialArts} />
              {character.level >= 2 && <RuleHelp name="Flurry of Blows" description={classAbilityHelp.flurryOfBlows} />}
            </div>
          )}
          {character.level >= 2 && (
            <>
              <DescribedAction helpName="Patient Defense" description={classAbilityHelp.patientDefense}
                disabled={disabled || bonusUsed || ki === 0}
                onClick={() => onAction({ kind: "patient-defense", turnId: turn.id })}>
                Patient Defense (bonus action · 1 ki)
              </DescribedAction>
              {combat.layout && <div className="combat-action-buttons">
                <button className="ghost-button" type="button" disabled={disabled || bonusUsed || ki === 0}
                  onClick={() => onAction({ kind: "step-of-the-wind", turnId: turn.id, movement: "dash" })}>
                  Step of the Wind · Dash (bonus action · 1 ki)
                </button>
                <button className="ghost-button" type="button" disabled={disabled || bonusUsed || ki === 0}
                  onClick={() => onAction({ kind: "step-of-the-wind", turnId: turn.id, movement: "disengage" })}>
                  Step of the Wind · Disengage (bonus action · 1 ki)
                </button>
                <RuleHelp name="Step of the Wind" description={classAbilityHelp.stepOfTheWind} />
              </div>}
            </>
          )}
        </>
      )}
      {classCategory && character.className === "fighter" && character.level >= 2 && (
        <DescribedAction helpName="Action Surge" description={classAbilityHelp.actionSurge}
          disabled={disabled || turn.actionSurged || surgeRemaining === 0}
          onClick={() => onAction({ kind: "action-surge", turnId: turn.id })}>
          {turn.actionSurged ? "Action Surge used this turn" : `Action Surge (${surgeRemaining} left)`}
        </DescribedAction>
      )}
      </>}
      {(classCategory || supportMenu) && character.className === "paladin" && actor && (
        <div className="combat-action-detail">
          {classCategory && <>
            {!actor.wildShape && <button type="button" className="ghost-button"
              disabled={disabled || !actionAvailable || !divineSenseRemaining(character)}
              onClick={() => onAction({ kind: "divine-sense", turnId: turn.id })}>
              Divine Sense · {divineSenseRemaining(character)} left (action)
            </button>}
            {isDevotion(character, 20) && !actor.wildShape && <button type="button" className="ghost-button"
              disabled={disabled || !actionAvailable || actor.antimagicSuppressed || supplies.holyNimbusSpent}
              onClick={() => onAction({ kind: "holy-nimbus", turnId: turn.id })}>
              Holy Nimbus {supplies.holyNimbusSpent ? "(spent)" : "(action)"}
            </button>}
            {isDevotion(character) && !actor.wildShape && <fieldset className="combat-action-fields"
              disabled={disabled || !actionAvailable}>
              <legend>Channel Divinity · {channelDivinity}/1</legend>
              {actor.sacredWeapon ? <button type="button" className="ghost-button"
                onClick={() => onAction({ kind: "end-sacred-weapon", turnId: turn.id })}>End Sacred Weapon (action)</button>
                : [false, true].map(hand => {
                  const gear = character.supplies?.equipment;
                  if (hand ? !gear?.offhand || actor.thrownOffhand : gear?.startingKit && !gear.weapon) return null;
                  return <button key={String(hand)} type="button" className="ghost-button"
                    disabled={!channelDivinity || actor.antimagicSuppressed || (throwableWeapon(character, actor, hand)?.remaining ?? 1) < 1}
                    onClick={() => onAction({ kind: "sacred-weapon", turnId: turn.id, offhand: hand })}>
                    Sacred Weapon · {hand ? "offhand" : "main hand"} (action)
                  </button>;
                })}
              <button type="button" className="ghost-button" disabled={!channelDivinity || actor.antimagicSuppressed}
                onClick={() => onAction({ kind: "turn-unholy", turnId: turn.id })}>Turn the Unholy (action)</button>
            </fieldset>}
            {character.level >= 14 && !actor.wildShape && <fieldset className="combat-action-fields"
              disabled={disabled || !actionAvailable || !cleansingTouchRemaining(character)}>
              <legend>Cleansing Touch · {cleansingTouchRemaining(character)} left</legend>
              <p className="small">End one spell as an action. Another hero must accept first.</p>
              {combat.combatants.flatMap(target => cleansingTouchOptions(combat, actor, target).map(option =>
                <button key={`${target.id}:${option.instance}`} type="button" className="ghost-button"
                  onClick={() => onAction({ kind: "cleansing-touch", turnId: turn.id, ...option })}>
                  {actor.id === target.id ? "End" : "Offer to end"} {SPELLS[option.effect].name} on {target.name}
                </button>))}
            </fieldset>}
          </>}
            <LayOnHandsControls targets={layOnHandsTargets(combat, actor)} remaining={layOnHandsRemaining(character)}
              disabled={disabled || !actionAvailable}
              onHeal={(targetId, points) => onAction({ kind: "lay-on-hands", turnId: turn.id, targetId, points })} />
            {combat.combatants.map(target => {
              const options = layOnHandsCures(combat, actor, target);
              if (!options.length) return null;
              const ids = cureSelection?.turn === turn.id && cureSelection.target === target.id
                ? cureSelection.ids.filter(id => options.some(option => option.id === id)) : [];
              const remaining = layOnHandsRemaining(character);
              return <fieldset key={target.id} className="combat-action-fields" disabled={disabled || !actionAvailable}>
                <legend>Cure {target.name} · 5 points each</legend>
                {options.map(({ id, label }) => <label key={id}>
                  <input type="checkbox" checked={ids.includes(id)} disabled={!ids.includes(id) && (ids.length + 1) * 5 > remaining}
                    onChange={event => setCureSelection({ turn: turn.id, target: target.id,
                      ids: event.target.checked ? [...ids, id] : ids.filter(value => value !== id) })} /> {label}
                </label>)}
                <button type="button" className="ghost-button" disabled={!ids.length || ids.length * 5 > remaining}
                  onClick={() => onAction({ kind: "lay-on-hands-cure", turnId: turn.id, targetId: target.id, cures: ids })}>
                  Cure with Lay on Hands ({ids.length * 5} points)
                </button>
              </fieldset>;
            })}
        </div>
      )}
       {(classCategory || bonusCategory || supportMenu) && character.className === "fighter" && secondWind}
      {(classCategory || bonusCategory) && character.className === "barbarian" && (
        <div className="combat-action-fields">
        {frenzyChoice}
        {relentlessChoice}
        {actor && isBerserker(character, 10) && intimidationTargets(combat, actor).map(({ target, extend }) =>
          <button key={target.id} type="button" className="ghost-button" disabled={disabled || !actionAvailable}
            onClick={() => onAction({ kind: "intimidating-presence", turnId: turn.id, targetId: target.id, extend })}>
            {extend ? "Extend Intimidating Presence" : "Intimidating Presence"} · {enemyLabels.get(target.id) ?? target.name} (action)
          </button>)}
         {rageAction}
        </div>
      )}
      {(classCategory || bonusCategory || supportMenu) && character.className === "bard" && (
        <div className="combat-action-fields">
          <label className="field">
            <span>Bardic Inspiration · d{inspirationDie(character.level)} · {bardUses} left</span>
            <select value={bardTarget?.id ?? ""} disabled={disabled || bonusUsed || !bardUses || !bardTargets.length}
              onChange={(event) => setInspirationTarget(event.target.value)}>
              <option value="">{bardTargets.length ? "Choose an ally" : "No eligible allies"}</option>
              {bardTargets.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
            </select>
          </label>
          <DescribedAction helpName="Bardic Inspiration" description={classAbilityHelp.inspiration(character.level)}
            disabled={disabled || bonusUsed || !bardUses || !bardTarget}
            onClick={() => bardTarget && onAction({ kind: "inspire", turnId: turn.id, targetId: bardTarget.id })}>
            Inspire (bonus action)
          </DescribedAction>
        </div>
      )}
      {supportMenu && actor && <TeamworkControls key={turn.id} combat={combat} actor={actor}
        hero={character} disabled={disabled} onAction={onAction} />}
      {supportMenu && <DescribedAction disabled={disabled || !actionAvailable}
        description="Make a Wisdom (Perception) check to find hidden creatures."
        onClick={() => onAction({ kind: "search", turnId: turn.id, useGuidance })}>
        Search (action)
      </DescribedAction>}
        {category === "Defense & movement" && (zone || prone) && (
         <div className="combat-movement">
           <h3>Movement</h3>
           <p className="muted small">{zone && `You’re at ${zone.name}. `}{movement} ft left</p>
           {zone && !moveBlockedBy && <p className="small" role="status">
             {path ? `${path.name} costs ${path.moveCost} ft. You’ll have ${movement-path.moveCost} ft left.` :
               destinations.some(d=>d.moveCost<=movement) ? "Moving is optional. Choose a destination here or on the map. Moving leaves your action free." :
               "No destination is within your remaining movement."}
           </p>}
            {showAdvanced && !planning && zone && <details className="combat-action-fields">
             <summary>Ready movement</summary>
             {actor?.readiedMove && <p className="small">Waiting for: {actor.readiedMove.trigger}</p>}
             {readyTriggerField}
             <button type="button" className="ghost-button"
               disabled={readyDisabled || !readyPreparation.trigger}
               onClick={() => void onAction({ kind: "ready-move", turnId: turn.id, ...readyPreparation })}>
               Ready movement
             </button>
           </details>}
          {moveBlockedBy && <p className="combat-condition-note small" id={movementHintId}>
            <strong className="condition-name">{moveBlockedBy}:</strong> You can’t move until this condition ends.
          </p>}
          {prone && (
            <div className="combat-condition-note small">
              <p id={standHintId}><strong>Prone:</strong> Crawling costs extra movement.
                {!canStand && (moveBlockedBy || conditions.includes("laughing")
                  ? " You can’t stand until the effect ends."
                  : " You don’t have enough movement to stand.")}</p>
               {!planning && <button className="ghost-button" type="button" disabled={disabled || !canStand} aria-describedby={standHintId}
                onClick={() => onAction({ kind: "stand", turnId: turn.id })}>
                Stand up ({standCost} ft of movement)
               </button>}
            </div>
          )}
           {zone && <label className="field">
             <span>Move along a path</span>
             <select value={path?.zoneId ?? ""} disabled={setupDisabled || Boolean(moveBlockedBy)}
              aria-describedby={moveBlockedBy ? movementHintId : undefined} onChange={(event) => setDestination(event.target.value)}>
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
           </label>}
           {!planning && <div className="combat-action-buttons">
            {hasteAction && <button className="ghost-button" type="button" disabled={disabled}
              onClick={() => onAction({ kind: "haste-action", turnId: turn.id, action: "dash" })}>Dash (Haste)</button>}
            {hasteAction && <button className="ghost-button" type="button" disabled={disabled}
              onClick={() => onAction({ kind: "haste-action", turnId: turn.id, action: "disengage" })}>Disengage (Haste)</button>}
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
            {!showAdvanced && zone && <p className="small muted">Dash gives you extra movement. Disengage lets you move without provoking opportunity attacks. Each uses your action.</p>}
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
           </div>}
          <details className="combat-movement-help small">
            <summary>Dash and Disengage rules</summary>
            <p><strong>Dash</strong> grants extra movement equal to your speed this turn.{" "}
              <strong>Disengage</strong> lets you move without provoking opportunity attacks this turn.</p>
          </details>
          {turn.disengaged && <p className="muted small">Disengaged for this turn.</p>}
          {moveThreats.length > 0 && (
            <p className="muted small">Moving will provoke: {moveThreats.map(({ enemy }) => enemy.name).join(", ")}.</p>
          )}
          {retreatThreats.length > 0 && (
            <p className="muted small">Retreating will provoke: {retreatThreats.map(({ enemy }) => enemy.name).join(", ")}.</p>
          )}
        </div>
      )}
       {!planning && category === "Defense & movement" && <DescribedAction helpName="Dodge"
        description="Until your next turn, attackers you can see have disadvantage against you, and you have advantage on Dexterity saves."
        disabled={disabled || !actionAvailable}
        onClick={() => onAction({ kind: "dodge", turnId: turn.id })}
      >
        Dodge (action)
      </DescribedAction>}
        {!planning && (bonusCategory || showAdvanced || canHide) &&
          (category === "Defense & movement" || (bonusCategory && bonusHide)) && <div className="combat-action-buttons">
        {actor && isThief(character, 9) && <label className="small">
          <input type="checkbox" checked={Boolean(supremeSneak)} disabled={disabled || !!turn.supremeSneak || !canSupremeSneak(combat, actor)}
            onChange={event => setSneakTurn(event.target.checked ? turn.id : undefined)} />
          Supreme Sneak · advantage on Hide, limit movement to {Math.floor(effectiveSpeed(combat, actor) / 2)} ft this turn
        </label>}
        {!bonusCategory && <button className="ghost-button" type="button" disabled={disabled || !actionAvailable || !canHide}
          onClick={() => onAction({ kind: "hide", turnId: turn.id, useGuidance, supremeSneak })}>
          Hide (action)
        </button>}
        {!bonusCategory && hasteAction && <button className="ghost-button" type="button" disabled={disabled || !canHide}
          onClick={() => onAction({ kind: "haste-action", turnId: turn.id, action: "hide", supremeSneak })}>Hide (Haste)</button>}
        {bonusHide && (
          <button className="ghost-button" type="button" disabled={disabled || bonusUsed || !canHide}
            onClick={() => onAction({ kind: "hide", turnId: turn.id, bonus: true, useGuidance, supremeSneak })}>
            Hide (bonus action · {bonusHide})
          </button>
        )}
        <p className="muted small">{canHide
          ? "Make a Dexterity (Stealth) check to hide from enemies that can’t see you."
          : "To hide, first move somewhere an enemy can’t see you."}</p>
      </div>}
       {!planning && (category === "Defense & movement" || bonusCategory) && bonusMovement && (
        <div className="combat-action-buttons">
          <button className="ghost-button" type="button" disabled={disabled || bonusUsed}
            onClick={() => onAction({ kind: "dash", turnId: turn.id, bonus: true })}>
            Dash (bonus action · {cunningAction ? "Cunning Action" : "Expeditious Retreat"})
          </button>
          {cunningAction && (
            <button className="ghost-button" type="button" disabled={disabled || bonusUsed || turn.disengaged}
              onClick={() => onAction({ kind: "disengage", turnId: turn.id, bonus: true })}>
              Disengage (bonus action · Cunning Action)
            </button>
          )}
        </div>
      )}
        {!planning && (category === "Spells" || supportMenu) && massHeal && <HealingAllocationControl key={`${turn.id}:mass`}
         combat={combat} source="mass_heal" pool={700}
         disabled={disabled || Boolean(actor?.rage) || !spendCombatAction(turn, massHeal).ok || !combatSpellSlotLevels(character, massHeal).length}
         onChoose={(allocations) => onAction({ kind: "allocate-healing", source: "mass_heal", turnId: turn.id, allocations })} />}
       {actor && bonusCategory && (canCastWeapon || spiritualWeapon) &&
         <SpiritualWeaponControl key={turn.id} character={character} combat={combat} actor={actor} disabled={disabled}
           onAction={onAction} canCast={canCastWeapon} />}
        {actor && (category === "Spells" || supportMenu) && canCastRevivify &&
          <RevivifyControl key={turn.id} character={character} combat={combat} actor={actor} disabled={disabled} onAction={onAction} />}
        {actor && category === "Spells" && (hasSustainedSpells || actor.concentration?.sustained) &&
          <SustainedSpellControl key={turn.id} character={character} combat={combat} actor={actor} disabled={disabled}
            canCast={canCastSpecial} onAction={onAction} />}
        {actor && category === "Spells" && canCastSpecial && spells.some(({ key }) => key === "dispel_magic") &&
          <DispelAreaControl key={turn.id} character={character} combat={combat} actor={actor} disabled={disabled} onAction={onAction} />}
        {actor && category === "Spells" && canCastSpecial && spells.some(({ key }) => key === "disintegrate") &&
          <DispelAreaControl character={character} combat={combat} actor={actor} disabled={disabled} onAction={onAction} disintegrate />}
         {actor && (category === "Spells" || category === "Defense & movement" || category === "Attacks") &&
          <DefensiveMagicControl character={character} actor={actor} combat={combat} disabled={disabled} onAction={onAction}
             wallsOnly={category === "Attacks"} />}
         {actor && <BattlefieldMagicControl key={`${category}:${actor.id}`} character={character} actor={actor} combat={combat} category={category}
           canCast={canCastSpecial} disabled={disabled} onAction={onAction} />}
         {actor && category === "Spells" && (hasFormSpell || activeFormSpell) && <FormSpellControl
           character={character} party={party} actor={actor} combat={combat} canCast={canCastSpecial} disabled={disabled} onAction={onAction} />}
         {actor && category === "Spells" && canUseWish && <WishControl character={character} actor={actor}
           combat={combat} disabled={disabled} onAction={onAction} />}
         {combat.timeStop?.casterId === actor?.id && combat.timeStop && <p className="small">Time Stop: {combat.timeStop.turns} extra turns left, including this one.</p>}
         {actor?.grapple && !swallower && showEscape && hasFreedomOfMovement(actor) &&
         <button type="button" className="ghost-button" disabled={disabled}
           onClick={() => onAction({ kind: "freedom-escape", turnId: turn.id })}>Escape grapple (5 ft)</button>}
         {category === "Spells" && !knownSpells.length && !canCastRevivify && !hasSustainedSpells && !hasBattlefieldSpells &&
           !hasFormSpell && !activeFormSpell && !canUseWish && !actor?.concentration?.sustained && <p className="muted small">
        {actor?.wildShape ? "Revert from Wild Shape before casting a spell." : "No prepared combat spells."}
      </p>}
        {(showTargetPicker || (category === "Spells" && (blockedSpells.length > 0 || (focused && spells.length > 0)))) &&
          <section className="combat-action-setup" aria-label="Action setup">
        <div className="combat-action-fields combat-action-picker">
         {!showActionPicker && !support && <p><ActionIcon kind={weaponIcon} /><strong>{weapon.name}</strong></p>}
         {showActionPicker && <label className="field">
           <span><ActionIcon kind={spell ? spellIcon : icons[category]} />{bonusCategory ? "Bonus spell or strike" : category === "Spells" ? "Spell" : "Action"}</span>
            <select disabled={setupDisabled} value={choice} onChange={(event) => chooseAction(event.target.value)}>
             {category === "Spells" && !spell && !blockedSpells.some(({ key }) => key === choice) && <option value={choice}>Choose a spell</option>}
              {bonusCategory && <option value="">Choose a bonus spell or strike</option>}
              {bonusCategory && frenzyBudget && <option value="frenzy" disabled={!frenzyBudget.ok}>
                Frenzy · {frenzyWeapon.name}{actor?.rage?.frenzyFromRound === combat.round + 1 ? " (from next turn)" : ""}
              </option>}
              {category === "Attacks" && <option value="attack">Attack · {equippedWeapon.name}</option>}
              {bonusCategory && canEquipOffhand && <option value="offhand" disabled={!spendWeaponAttack(turn, character, undefined, true).ok}>
                Offhand attack · {offhandWeapon.name}{turn.offhandReady ? "" : " (attack with your main weapon first)"}
              </option>}
             {(category === "Attacks" || bonusCategory) && martialArts && <>
                 {!bonusCategory && <option value="unarmed">Unarmed Strike · Attack action</option>}
                <option value="martial-arts" disabled={!spendWeaponAttack(turn, character, "martial-arts").ok}>
                  Martial Arts · bonus unarmed strike
                </option>
                {character.level >= 2 && (
                  <option value="flurry-of-blows" disabled={!spendWeaponAttack(turn, character, flurryStrike).ok}>
                    {flurryStrike === "flurry-follow-up" ? "Flurry of Blows · second strike" : "Flurry of Blows · two strikes (1 ki)"}
                  </option>
                )}
              </>}
              {category === "Attacks" && (showAdvanced || shove) && <option value="shove">Shove · replaces one attack</option>}
              {category === "Attacks" && (showAdvanced || grapple) &&
               <option value="grapple" disabled={Boolean(heldTarget || supplies.equipment?.shield || supplies.equipment?.offhand)}>
                 Grapple · {heldTarget || supplies.equipment?.shield || supplies.equipment?.offhand ? "requires a free hand" : "replaces one attack"}
              </option>}
               {(category === "Spells" || bonusCategory) && (bonusCategory ? bonusSpells : spells).map((candidate) => {
                const blocker = spellSetupProblem(candidate);
                return (
                  <option key={candidate.key} value={candidate.key} disabled={Boolean(actor?.rage || blocker)}>
                    {candidate.name} · {blocker ?? candidate.castingTime}
                 </option>
               );
              })}
              {(category === "Spells" || bonusCategory) && blockedSpells
                .filter((candidate) => !bonusCategory || candidate.castingTime === "bonus action")
                .map((candidate) => <option key={candidate.key} value={candidate.key} disabled>{candidate.name} · blocked by Silence</option>)}
             </select>
           </label>}
          {allActions ? castingModifiers : spell && (hasCastingModifiers || slotInCastingOptions) && (
            <details key={spell.key} className="combat-action-fields">
              <summary>Casting options{metamagic ? ` · ${METAMAGIC[metamagic].name}` : ""}{familiar ? ` · ${familiar.name}` : ""}</summary>
              {castingModifiers}
              {slotInCastingOptions && spellSlotPicker}
            </details>
          )}
         {usesTargetForm && <>
          {metamagic === "careful" && spell && (origin || groupSpell) && <fieldset>
            <legend>Careful Spell · {carefulIds.length}/{carefulLimit} chosen</legend>
            <p className="small">{carefulCandidates.length
              ? "Choose creatures to automatically succeed on their saves. Successful saves can still take damage."
              : "No eligible creatures selected."}</p>
            {carefulCandidates.map(({ id, name }) => <label key={id}>
              <input type="checkbox" checked={carefulIds.includes(id)}
                disabled={disabled || (carefulIds.length >= carefulLimit && !carefulIds.includes(id))}
                onChange={event => setCarefulChoice({ turnId: turn.id, spell: spell.key,
                  ids: event.target.checked ? [...carefulIds, id] : carefulIds.filter(candidate => candidate !== id) })} /> Protect {name}
            </label>)}
          </fieldset>}
          {chooseHeightenedTarget && spell && <label className="field">
            <span>Heightened Spell target</span>
            <select value={heightenedTargetId ?? ""} disabled={disabled || !heightenedCandidates.length}
              onChange={event => setHeightenedChoice({ turnId: turn.id, spell: spell.key, id: event.target.value })}>
              <option value="">Choose one creature</option>
              {heightenedCandidates.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
            </select>
          </label>}
           {heightenedNeedsSave && <p className="small">Heightened Spell requires a target that makes a saving throw against {spell?.name}.</p>}
         {projectile && projectile.remaining > 0 && <label className="small">
           {!projectile.automatic && <input type="checkbox" checked={Boolean(thrown)}
             onChange={(event) => setThrowHand(event.target.checked ? hand : undefined)} />}
             {" "}Throw · {actor && submerged(combat, actor) ? projectile.range : `${projectile.range}/${projectile.longRange}`} ft. · {
               projectile.pact ? "lands in the target’s zone" : `${projectile.remaining} available until combat ends`}
         </label>}
         {projectile && projectile.remaining <= 0 && <p className="small">All copies thrown. Using an unarmed strike until combat ends.</p>}
         {category === "Attacks" && !shove && !grapple && actor && underwaterDisadvantage(combat, actor, weapon) &&
           <p className="small">Underwater: {weapon.name} has disadvantage.</p>}
         <p className="combat-action-cost small">
             {frenzy || offhand || spell?.castingTime === "bonus action" || monkStrike === "martial-arts" || monkStrike === "flurry-of-blows"
             ? "Bonus action" : monkStrike === "flurry-follow-up" ? "Remaining Flurry strike"
               : spell || help || stabilize ? "Action" : "Attack action"}
         </p>
         {spell && (
           <div className="combat-spell-summary rule-help-row" aria-live="polite">
             <p className="small muted">
                 {spell.level ? `Level ${spell.level}` : "Cantrip"} · Range: {spell.range}
                 {!showAdvanced && usesSpellSlot && (slotLevel
                   ? ` · Level ${slotLevel} slot (${remainingSlots(character, slotLevel)} left)`
                   : noSlot && (slots.length ? " · Choose a spell slot" : " · No remaining slots"))}
                {atWill && " · At will (no slot)"}
                {metamagic === "twinned" && !noSlot && ` · ${metamagicCost(metamagic, slotLevel ?? 0)} sorcery point${metamagicCost(metamagic, slotLevel ?? 0) === 1 ? "" : "s"}`}
                {spell.key === "bane" && thiefOfFiveFates && " · Thief of Five Fates (once per long rest)"}
               {spell.concentration && " · Concentration"}
             </p>
             <SpellHelp spell={spell} />
          </div>
        )}
        {actionDescription && <p className="combat-action-detail small" aria-live="polite">{actionDescription}</p>}
        {spell && <ControlSpellFields spell={spell.key} value={controlCast} onChange={setControlCast} disabled={disabled} />}
        {spell?.key === "divine_word" && <label>
          <input type="checkbox" checked={outsidersAway} disabled={disabled} onChange={(event) => setOutsidersAway(event.target.checked)} />
          The selected celestials, elementals, fey, and fiends are away from their home plane.
        </label>}
        {arcanum && <p className="small">Mystic Arcanum · {arcanum === "available" ? "1 use" : "spent until your next long rest"}</p>}
         {showAdvanced && spellSlotPicker}
         {(showAdvanced || reckless) && (choice === "attack" || frenzy) && canBeReckless && !turn.weaponAttacks && !turn.frenzyAttacked && (
          <div className="rule-help-row">
            <label>
               <input type="checkbox" checked={reckless} disabled={setupDisabled || !budget.ok}
                onChange={(event) => setReckless(event.target.checked)} />
              {" "}Reckless Attack
            </label>
            <RuleHelp name="Reckless Attack" description={classAbilityHelp.recklessAttack} />
          </div>
        )}
         {areaSpell && !placingGuardians && (
          <label className="field">
              <span>{placingIllusion ? "Illusion zone" : placingLights ? "First light zone"
                  : areaSpell.teleport ? "Destination zone" : areaSpell.directionalArea ? "Aim zone"
                    : shape ? "First affected zone" : "Center zone"}</span>
              <select disabled={setupDisabled || !origins.length} value={origin?.id ?? ""} onChange={(event) => {
               setSelectionId(event.target.value);
                setGroupSelections([]);
                setHotZones([]);
             }} required>
               <option value="">{origins.length ? "Choose a zone" : "No reachable zones"}</option>
               {origins.map(({ id, name, distance }) => <option key={id} value={id}>
                 {areaSpell.directionalArea && distance === 0 ? `Only this zone · ${name}` : `${name} · ${distance} ft`}
               </option>)}
            </select>
          </label>
            )}
           {shape && origin && <fieldset>
             <legend>{shape.kind === "wall" ? "Wall path" : shape.kind === "meteors" ? "Impact zones" : "Fire Storm cubes"}</legend>
             <p className="small">{selectedZones.map((id) => origins.find((zone) => zone.id === id)?.name).join(" → ")}</p>
             {moreAreaZones.length > 0 && <label className="field"><span>Add a zone</span>
               <select value="" disabled={disabled} onChange={(event) => setGroupSelections([...groupSelections, event.target.value])}>
                 <option value="" disabled>Choose a zone</option>
                 {moreAreaZones.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
               </select>
             </label>}
             {groupSelections.length > 0 && <button type="button" className="ghost-button" disabled={disabled}
               onClick={() => setGroupSelections(groupSelections.slice(0, -1))}>Remove last zone</button>}
             {placementIncomplete && <p className="small">{shape.kind === "meteors" ? "Choose four impact points, or all visible zones if fewer than four."
               : "Each selected cube must touch another selected cube."}</p>}
             {heatChoices.length > 0 && <p className="small">Choose nearby zones on the wall’s hot side:</p>}
             {heatChoices.map(({ id, name }) => <label key={id}>
               <input type="checkbox" checked={hotZones.includes(id)} disabled={disabled}
                 onChange={(event) => setHotZones(event.target.checked ? [...hotZones, id] : hotZones.filter((zone) => zone !== id))} />
               {" "}{name}
             </label>)}
           </fieldset>}
            {(placingGuardians || prismaticWall) && (
              <fieldset>
                <legend>{prismaticWall ? "Prismatic Wall" : "Spirit Guardians"}</legend>
                {placingGuardians && <label className="field"><span>Damage type</span>
                 <select value={guardianDamageType} disabled={disabled}
                   onChange={(event) => setGuardianDamageType(event.target.value === "necrotic" ? "necrotic" : "radiant")}>
                   <option value="radiant">Radiant (good or neutral)</option>
                   <option value="necrotic">Necrotic (evil)</option>
                 </select>
                </label>}
               {visibleForGuardians.length > 0 && <p className="small">Exempt visible creatures:</p>}
               {visibleForGuardians.map(({ id, name }) => <label key={id}>
                 <input type="checkbox" disabled={disabled} checked={guardianExemptions.includes(id)}
                   onChange={(event) => setGuardianExemptions(event.target.checked
                     ? [...guardianExemptions, id] : guardianExemptions.filter((candidate) => candidate !== id))} />
                 {" "}{name}
               </label>)}
             </fieldset>
           )}
           {placingIllusion && (
             <>
               <label className="field">
                 <span>Illusion type</span>
                  <select disabled={setupDisabled} value={illusionKind} onChange={(event) =>
                   setIllusionKind(event.target.value === "sound" ? "sound" : "image")}>
                   <option value="image">Small object image</option>
                   <option value="sound">Sound</option>
                 </select>
               </label>
               <label className="field">
                 <span>Illusion description</span>
                  <input disabled={setupDisabled} value={illusionDescription} maxLength={120} required
                   onChange={(event) => setIllusionDescription(event.target.value)} />
               </label>
             </>
           )}
           {placingLights && origin && Array.from({ length: 3 }, (_, index) => (
             <label className="field" key={index}>
               <span>Light {index + 2} zone (optional)</span>
                <select value={groupSelections[index] ?? ""} disabled={setupDisabled} onChange={(event) => {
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
            {repeatedHits && <div className="combat-action-detail combat-hit-targeting">
             <span className="small">{splitTargets ? `Assign the ${hitLabel} to targets.` : `All ${groupCount} ${hitLabel} go to the same target.`}</span>
              <button className="ghost-button" type="button" disabled={setupDisabled || !targetOptions.some(({ inRange }) => inRange)}
               onClick={() => {
                 if (splitTargets) setSelectionId(groupSelectionIds[0] ?? "");
                 setGroupSelections([]);
                 setSplitTargets(!splitTargets);
               }}>
               {splitTargets ? "Use one target" : `Split ${hitLabel}`}
             </button>
            </div>}
            {showRepellingBlast && <fieldset>
              <legend>Repelling Blast</legend>
              <p className="small">Push up to 10 feet directly away on a hit if the map has a clear path.</p>
              {repellingBeams.map((push, index) => <label key={index}>
                <input type="checkbox" checked={push} disabled={setupDisabled}
                  onChange={event => setRepellingChoice({ turnId: turn.id, beams: repellingBeams.map((beam, position) =>
                    position === index ? event.target.checked : beam) })} /> Push with beam {index + 1}
              </label>)}
            </fieldset>}
          {choice === "attack" && actor && beastMultiattackForm(actor) && !turn.beastMultiattack &&
            <button type="button" className="ghost-button" disabled={setupDisabled || !actionAvailable || turn.slowed}
              onClick={() => onAction({ kind: "beast-multiattack", turnId: turn.id })}>Use beast Multiattack · action</button>}
          {choice === "attack" && beast && (beast.alternateMelee?.length || beast.rangedAttack || swallowAvailable) && <label className="field">
             <span>Beast attack</span>
             <select value={naturalAttack ?? ""} disabled={setupDisabled || Boolean(turn.beastMultiattack)} onChange={event => {
               const value = event.target.value;
                setNaturalChoice(value ? { form: beast.key, attack: value === "ranged" || value === "swallow" ? value : Number(value) } : undefined);
             }}>
               <option value="">{beast.meleeName ?? "Natural attack"}</option>
               {beast.alternateMelee?.map((attack, index) => <option key={index} value={index}>
                 {attack.meleeName}{attack.proneTargetOnly ? " (prone target only)" : ""}
               </option>)}
                {beast.rangedAttack && <option value="ranged">{beast.rangedAttack.name}</option>}
                {swallowAvailable && <option value="swallow">Swallow held creature</option>}
             </select>
           </label>}
           {groupSpell && (!repeatedHits || splitTargets) && (!areaSpell || origin) ? (
           Array.from({ length: groupCount }, (_, index) => (
             <label className="field" key={index}>
                <span>{groupSpell.group?.kind === "darts" ? `Dart ${index + 1} target` : groupSpell.group?.kind === "rays"
                  ? `Attack ${index + 1} target` : chain ? (index === 0 ? "First target" : `Jump ${index} target (optional)`)
                   : `Target ${index + 1}${index > 0 && !groupSpell.twinned ? " (optional)" : ""}`}</span>
                   <select disabled={setupDisabled || !(chain && index > 0 ? jumpOptions : targetOptions).length} value={groupSelectionIds[index]}
                    onChange={(event) => chooseGroupTarget(index, event.target.value)}>
                   <option value="" disabled={(index === 0 || repeatedHits) && Boolean(defaultTarget)}>
                     {chain && index > 0 && !chainPrimary ? "Choose the first target" : "Choose a target"}
                   </option>
                  {(chain && index > 0 ? jumpOptions : targetOptions).map(({ candidate, distance, inRange }) => (
                   <option key={candidate.id} value={candidate.id} disabled={!inRange}>
                      {targetName(candidate)} ({allegiance(candidate)}) · {targetHealth(candidate)}
                     {distance !== null && Number.isFinite(distance) ? ` · ${distance} ft` : ""}
                     {!inRange ? " (out of range)" : ""}
                   </option>
                 ))}
               </select>
             </label>
           ))
          ) : !areaSpell && !rosterAttack && (
          <label className="field">
            <span>Target</span>
              <select disabled={setupDisabled || (!targetOptions.length && !blockedTargets.length)} value={target?.id ?? ""}
               onChange={(event) => chooseTarget(event.target.value)} required>
                 <option value="" disabled={Boolean(selfSpell || (!planning && nearestEnemy && !planIssue))}>
                  {hasTargetInRange ? "Choose a target" : targetOptions.length ? "No targets in range" : "No eligible targets"}
               </option>
               {targetOptions.map(({ candidate, distance, inRange, approach }) => (
                <option key={candidate.id} value={candidate.id} disabled={!inRange}>
                     {spell?.key === "produce_flame" && candidate.id === character.id ? "Hold flame (self)"
                        : `${targetName(candidate)} (${allegiance(candidate)}) · ${targetHealth(candidate)}`}
                  {distance !== null && Number.isFinite(distance) ? ` · ${distance} ft` : ""}
                  {approach ? ` (move ${approach.feet} ft)` : !inRange ? " (out of range)" : ""}
                </option>
               ))}
               {blockedTargets.map(({ candidate, reason }) => (
                 <option key={candidate.id} value={candidate.id} disabled>{targetName(candidate)} ({allegiance(candidate)}) · {reason}</option>
               ))}
             </select>
             {blockedTargets.length > 0 && (
               <small className="muted">{blockedTargets.map(({ candidate, reason }) => `${candidate.name}: ${reason}`).join(" ")}</small>
             )}
          </label>
        )}
        {pushOptions.length > 0 && (
          <label className="field">
            <span>Shove outcome on success</span>
             <select value={pushDestination ?? ""} disabled={setupDisabled} onChange={(event) => setPushZone(event.target.value)}>
              <option value="">Knock prone</option>
              {pushOptions.map(({ zoneId, name }) => <option key={zoneId} value={zoneId}>Push to {name}</option>)}
            </select>
          </label>
        )}
         {areaSpell?.teleport?.companion && (
            <label className="field">
             <span>Companion (optional)</span>
              <select disabled={setupDisabled || !companions.length} value={companion?.id ?? ""}
               onChange={(event) => setCompanionId(event.target.value)}>
               <option value="">Travel alone</option>
               {companions.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
             </select>
            </label>
         )}
         {category === "Attacks" && actor && !turn.pendingAttack && turn.hordeBreaker && !planning && (
           <div className="combat-action-fields">
             <p className="small">Horde Breaker · extra attack with {turn.hordeBreaker.weaponName}</p>
             {hordeBreakerTargets(combat, character, actor).filter(target => target.kind === "monster").map(target =>
               <button type="button" className="ghost-button" key={target.id} disabled={disabled}
                 onClick={() => onAction({ kind: "attack", turnId: turn.id, targetId: target.id, hordeBreaker: true })}>
                 Attack {target.name}
               </button>)}
           </div>
         )}
         {groupSpell?.key === "blindness_deafness" && (
           <label className="field">
             <span>Apply condition</span>
              <select value={condition} disabled={setupDisabled} onChange={(event) => setCondition(event.target.value === "deafened" ? "deafened" : "blinded")}>
               <option value="blinded">Blinded</option>
               <option value="deafened">Deafened</option>
             </select>
           </label>
         )}
          {restoreCondition && (
           <label className="field">
             <span>Condition to remove</span>
              <select value={restoreCondition} disabled={setupDisabled} onChange={(event) =>
               setChosenRestoration(restoreChoices.find((status) => status === event.target.value))}>
               {restoreChoices.map((status) => <option key={status} value={status}>{status}</option>)}
             </select>
           </label>
         )}
         {energyType && (
           <label className="field">
             <span>Resist damage type</span>
              <select value={energyType} disabled={setupDisabled} onChange={(event) =>
               setChosenEnergyType(EnergyDamageTypeSchema.parse(event.target.value))}>
                {(spell?.key === "fire_shield" ? ["fire", "cold"] : EnergyDamageTypeSchema.options).map((type) =>
                  <option key={type} value={type}>{type}</option>)}
             </select>
           </label>
         )}
          {upcastDamageType && (
           <label className="field">
             <span>Extra damage dice</span>
              <select disabled={setupDisabled} value={upcastDamageType} onChange={(event) =>
               setChosenDamageType(damageTypes.find((type) => type === event.target.value))}>
               {damageTypes.map((type) => <option key={type} value={type}>{type}</option>)}
             </select>
           </label>
          )}
          {spell?.key === "greater_restoration" && (
            <>
              <label className="field">
                <span>Effect to end</span>
                <select disabled={disabled || !greaterRestoration} value={greaterRestoration ?? ""}
                  onChange={(event) => setChosenGreater(event.target.value)}>
                  {!greaterRestoration && <option value="">No tracked effect</option>}
                  {greaterChoices.map((choice) => <option key={choice}>{choice}</option>)}
                </select>
              </label>
              <label><input type="checkbox" checked={restorationComponents} disabled={disabled}
                onChange={(event) => setRestorationComponents(event.target.checked)} /> The DM confirms diamond dust worth 100 gp.</label>
            </>
          )}
          {spell?.key === "enlarge_reduce" && (
            <label className="field">
              <span>Change size</span>
              <select value={sizeChange} disabled={disabled}
                onChange={(event) => setSizeChange(event.target.value === "reduced" ? "reduced" : "enlarged")}>
                <option value="enlarged">Enlarge</option>
                <option value="reduced">Reduce</option>
              </select>
            </label>
          )}
           {spell?.key === "true_seeing" && <label>
            <input type="checkbox" checked={restorationComponents} disabled={disabled}
              onChange={(event) => setRestorationComponents(event.target.checked)} /> Confirm 25 gp of eye ointment (consumed).
           </label>}
           {defensiveConfirmation && <label>
             <input type="checkbox" checked={restorationComponents} disabled={disabled}
               onChange={(event) => setRestorationComponents(event.target.checked)} /> Confirm with the DM: {defensiveConfirmation}
           </label>}
           {spell?.key === "forcecage" && <label className="field"><span>Forcecage form</span>
             <select value={cageForm} disabled={disabled} onChange={(event) => setCageForm(event.target.value === "bars" ? "bars" : "box")}>
               <option value="box">Solid box</option><option value="bars">Barred cage</option>
             </select>
           </label>}
           {spell?.key === "reverse_gravity" && <label className="field"><span>Ceiling height in feet (0 for open sky)</span>
             <input type="number" min={0} max={100} value={ceilingFeet} disabled={disabled}
               onChange={(event) => setCeilingFeet(Number(event.target.value))} />
           </label>}
           {origin && (spell?.key === "reverse_gravity" || spell?.key === "storm_of_vengeance") && <fieldset>
             <legend>{spell.key === "reverse_gravity" ? "Creatures with a reachable anchor (DM confirmed)" : "Round-three lightning targets (up to six)"}</legend>
             {areaTargets.map(({ id, name }) => <label key={id}>
               <input type="checkbox" checked={areaCreatures.includes(id)}
                 disabled={disabled || (spell.key === "storm_of_vengeance" && areaCreatures.length >= 6 && !areaCreatures.includes(id))}
                 onChange={(event) => setAreaCreatures(event.target.checked ? [...areaCreatures, id] : areaCreatures.filter((entry) => entry !== id))} /> {name}
             </label>)}
            </fieldset>}
             {sculptCandidates.length > 0 && <fieldset>
              <legend>Sculpt Spells · {sculptedIds.length}/{sculptLimit} protected</legend>
              {sculptCandidates.map(({ id, name }) => <label key={id}>
                <input type="checkbox" checked={sculptedIds.includes(id)}
                  disabled={disabled || (sculptedIds.length >= sculptLimit && !sculptedIds.includes(id))}
                  onChange={event => setSculptChoice({ turnId: turn.id,
                    ids: event.target.checked ? [...sculptedIds, id] : sculptedIds.filter(candidate => candidate !== id) })} /> Protect {name}
              </label>)}
             </fieldset>}
         </>}
        </div>
        {usesTargetForm && <>
       {origin && areaSpell && !areaSpell.teleport && !placingLights && !placingIllusion && (
        <p className="small" aria-live="polite">
           <strong>{areaSpell.directionalArea
             ? `${areaSpell.directionalArea.length} ft ${areaSpell.directionalArea.shape}:`
              : showAreaZones ? "Affected zones:" : `${areaSpell.areaRadiusFeet} ft radius:`}</strong>{" "}
            {showAreaZones
              ? areaZones.map((id) => combat.layout?.zones.find((zone) => zone.id === id)?.name ?? id).join(", ")
              : groupSpell ? "Choose the creatures to affect." : areaTargets.length
            ? areaTargets.map(candidate => actor && candidate.id !== actor.id && !canLocateCombatant(combat, actor, candidate)
                ? "Unknown creature" : `${targetName(candidate)} (${allegiance(candidate)})`).join(", ")
            : "No creatures in the area."}
        </p>
      )}
       {!budget.ok && <p className="muted small">{budget.error}</p>}
         {groupError && (planning || actionHint !== groupError) && <p className="muted small" aria-live="polite">{groupError}</p>}
        {lightsError && <p className="muted small" aria-live="polite">{lightsError}</p>}
        {spellBlocker && <p className="muted small">{spell?.name} · {spellBlocker}.</p>}
      {ammo && <p className="muted small">{ammo.error ?? `${ammo.name} × ${ammo.quantity} remaining.`}
        {weapon.loading && " Loading: one shot per action."}</p>}
       {handsBlocked && !ammo && <p className="muted small">{shieldBlocksWeapon
         ? "Your shield occupies the other hand. You can wield a lance one-handed while mounted."
         : `Release your grapple to attack with ${weapon.name}.`}</p>}
         {!areaSpell && !hasTargetInRange && targetOptions.length > 0 && zone && !support && (
          <div className="combat-range-notice">
            <p className="small">No targets in range. Move closer or choose another action.</p>
             <button type="button" className="ghost-button" disabled={setupDisabled} onClick={openMovement}>Open movement</button>
          </div>
        )}
        {approach && <div className="combat-range-notice">
          <p className="small" role="status">Move {approach.feet} ft to {approach.destination}, then attack.
            {" "}You’ll have {movement-approach.cost} ft of movement left.</p>
          <button type="button" className="ghost-button" disabled={setupDisabled} onClick={openMovement}>Open movement</button>
        </div>}
        {rosterAttack && !approach && <p className="small muted">{planning ? "Select an enemy to plan your attack."
          : !budget.ok ? "Choose another action or end your turn."
          : "Check your target, then roll to see if you hit."}</p>}
        {dice && <p className="roll-preview small" id={dicePreviewId}>
          <ActionIcon kind={actionIcon} />
          {spell?.secondaryAreaDamage && <ActionIcon kind={spell.secondaryAreaDamage.type} />}
          <strong>Dice:</strong> {dice}
        </p>}
        </>}
      </section>}
        {showAdvanced && !planning && actor && <details className="combat-enemies">
        <summary>Browse actions by enemy</summary>
        <CombatEnemyOptions character={character} combat={combat} actor={actor} enemyLabels={enemyLabels}
          disabled={disabled}
          onChoose={(action, enemyId) => {
            setCategory(spells.some(({ key }) => key === action) ? "Spells" : action === "help" ? "Heal & aid" : "Attacks");
            chooseAction(action, enemyId);
          }}
          onMove={moveTo} />
        </details>}
      </div>
      </div>
      {rollResult}
      <footer className="combat-submit" role="group" aria-label="Turn controls">
        {selectedName && <p className="combat-selection small" aria-live="polite">
          {usesTargetForm && <><ActionIcon key={`${actionIcon}-${selectedId}`} kind={actionIcon} /><strong>{actionName}</strong> · </>}
          {category === "Defense & movement" ? "Destination" : areaSpell ? "Spell aim" : groupedTarget ? "First target" : "Target"}: <strong>{selectedName}</strong>
          {selectedCreature && <span className="side-label" data-enemy={!partySide(selectedCreature) || undefined}> · {allegiance(selectedCreature)}</span>}
          {alliesInArea.length > 0 && <strong className="friendly-warning">
            <ActionIcon kind="shield" />Party in the area: {alliesInArea.map(targetName).join(", ")}
          </strong>}
        </p>}
        {combat.layout && <button className="ghost-button encounter-jump combat-map-jump" type="button" aria-label="View encounter"
          aria-controls="table-encounter" onClick={(event) => onViewEncounter(event.currentTarget)}>Map</button>}
         {!planning && usesTargetForm && (
          <button className="primary-button" type="submit" aria-describedby={dice ? dicePreviewId : undefined}
              disabled={disabled || Boolean(actionHint)}>
            {(dice?.includes("d20") || shove || grapple) && <DieIcon sides={20} className="roll-die-icon" />}
            {stabilize ? "Roll Medicine check" : shove ? "Roll shove" : grapple ? "Roll grapple" : help ? "Help"
              : darts ? `Cast & roll ${groupCount} darts`
              : spell ? spell.resolution === "attack" && !spell.group && !holdingFlame ? "Roll spell attack" : "Cast spell" : approach ? "Move and attack" : "Roll attack"}
          </button>
        )}
         {!planning && category === "Defense & movement" && zone && (
          <button className="primary-button" type="button" disabled={disabled || !path}
             onClick={() => path && moveTo(path.zoneId)}>{path?.jumping ? "Jump" : "Move"}</button>
        )}
         {!planning && <button className="ghost-button combat-end-turn" type="button" disabled={disabled}
          onClick={() => onAction({ kind: "end-turn", turnId: turn.id })}>
          End turn
         </button>}
         {planIssue && <p className="combat-action-error small" role="status">{planIssue}</p>}
         {!planning && usesTargetForm && !planIssue && actionHint && actionHint !== spellBlocker &&
           budget.ok && actionHint !== lightsError && actionHint !== ammo?.error &&
           <p className="action-hint small">{actionHint}</p>}
        {actionErrorNotice}
      </footer>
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
