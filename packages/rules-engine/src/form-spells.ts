import type { Ability, Character, Combatant, CombatState, FormSpellInput } from "@dnd/shared";
import { BESTIARY, isMonsterKey, monsterStats, type Monster } from "./bestiary";
import { breakSanctuary, creatureType, globeBlocks, sanctuaryDefense } from "./defensive-magic";
import {
  auraOfProtectionBonus, canConcentrate, canTakeCombatAction, canTargetCombatant, combatSaveMode, combatSavingThrow, combatTurn,
  currentCombatant, isCombatTarget, pendingCombatReaction, randomId, spendCombatAction, updateGrapples, useLegendaryResistance,
} from "./combat";
import { savingThrowModifier } from "./character";
import { controlAllows } from "./combat-control";
import { defaultRng, type Rng } from "./dice";
import { antimagicAt, canSeeCombatant, encounterEffectDistance, isSilenced } from "./encounter-layout";
import { canCastInForm, characterSpells, hasVerbalComponent, mysticArcanumStatus, SPELLS, spellRangeFeet, spellSaveDC, spendMysticArcanum, spendSpellSlot } from "./spells";
import { breakInvisibility, reconcileSpellConditions } from "./spell-conditions";
import { revertWildShape } from "./wild-shape";
import { revealCombatant } from "./stealth";

type FormSpell = FormSpellInput["spell"];
export const formSpells = ["animal_shapes", "polymorph", "shapechange", "true_polymorph"] as const;

const xpAtLevel = [10, 200, 450, 700, 1100, 1800, 2300, 2900, 3900, 5000, 5900, 7200, 8400, 10000,
  11500, 13000, 15000, 18000, 20000, 22000, 25000];
const innateShapechangers = new Set(["doppelganger", "mimic", "imp", "quasit", "rakshasa", "succubus_incubus", "werebear", "wereboar",
  "wererat", "weretiger", "werewolf", "vampire", "oni", "night_hag", "green_hag", "jackalwere", "yuan_ti_abomination"]);
const profileList: Monster[] = Object.values(BESTIARY);

export function formOptions(spell: FormSpell, level: number | undefined, target: Combatant): Monster[] {
  const xp = level === undefined ? monsterStats({ ...target, wildShape: undefined })?.xp ?? target.formLimitXp ?? 0 : xpAtLevel[Math.min(20, level)];
  return profileList.filter((form) => {
    if (form.key === "bystander") return false;
    const type = creatureType({ ...target, wildShape: undefined, summoned: undefined, kind: "monster", monsterKind: form.key });
    if (spell === "animal_shapes") return type === "beast" && form.xp <= 1100 && form.size !== "Huge" && form.size !== "Gargantuan";
    if (form.xp > xp) return false;
    if (spell === "polymorph") return type === "beast";
    return spell !== "shapechange" || (type !== "undead" && type !== "construct");
  });
}

export function validFormTarget(state: CombatState, source: Combatant, recipient: Combatant, spell: FormSpell, reuse = false) {
  if (!isCombatTarget(recipient) || recipient.hp <= 0 || recipient.moonbeamSuppressed) return false;
  if (spell === "shapechange") return source.id === recipient.id;
  if (reuse) return recipient.wildShape?.magic?.concentrationId === source.concentration?.id && recipient.wildShape?.magic?.sourceId === source.id;
  const info = SPELLS[spell];
  return !((spell === "polymorph" || spell === "true_polymorph") && recipient.monsterKind && innateShapechangers.has(recipient.monsterKind)) &&
    (spell !== "animal_shapes" || recipient.id !== source.id) &&
    canTargetCombatant(state, source, recipient, info) && canSeeCombatant(state, source, recipient) &&
    (encounterEffectDistance(state, source, recipient) ?? 0) <= (spellRangeFeet(info) ?? 0);
}

function applyForm(target: Combatant, source: Combatant, profile: Monster, focus: NonNullable<Combatant["concentration"]>,
  spell: FormSpell, hero: Character | undefined, reuse: boolean): Combatant {
  const normal = revertWildShape(target);
  const form = { form: profile.key, normalHp: normal.hp, normalMaxHp: normal.maxHp, normalAc: normal.ac,
    normalBattlefieldSaves: normal.battlefieldSaves,
    concentrationSaveModifier: normal.concentration?.saveModifier,
    expiresRound: focus.expiresRound,
    magic: { spell, sourceId: source.id, concentrationId: focus.id },
    ...(normal.kind === "monster" && { normalMonsterUses: { slots: normal.monsterSlotsUsed, legendaryResistance: normal.legendaryResistanceSpent,
      legendaryActions: normal.legendaryActionsSpent, healingTouch: normal.healingTouchSpent } }) };
  const retainMind = spell === "shapechange" || spell === "animal_shapes";
  const updated: Combatant = { ...normal, wildShape: form, hp: spell === "shapechange" && reuse ? Math.min(target.hp, profile.hp) : profile.hp,
    maxHp: profile.hp, ac: profile.ac, shillelagh: undefined, grapple: undefined,
    monsterSlotsUsed: undefined, legendaryResistanceSpent: undefined, legendaryActionsSpent: undefined, healingTouchSpent: undefined,
    conditions: normal.conditions.filter((condition) => condition !== "grappled"),
    battlefieldSaves: { dex: profile.saves?.dex ?? 0, con: profile.saves?.con ?? 0,
      wis: retainMind ? normal.battlefieldSaves?.wis ?? profile.saves?.wis ?? 0 : profile.saves?.wis ?? 0 } };
  if (updated.concentration) updated.concentration = { ...updated.concentration,
    saveModifier: hero && spell === "shapechange" ? savingThrowModifier(hero, "con", updated) : updated.battlefieldSaves!.con };
  return updated;
}

export function enterPermanentForm(character: Character, actor: Combatant): Combatant {
  const record = character.supplies?.permanentForm;
  if (!record || actor.hp <= 0 || !isMonsterKey(record.form)) return actor;
  const profile: Monster = BESTIARY[record.form];
  return { ...actor, hp: Math.min(record.hp, profile.hp), maxHp: profile.hp, ac: profile.ac,
    battlefieldSaves: { dex: profile.saves?.dex ?? 0, con: profile.saves?.con ?? 0, wis: profile.saves?.wis ?? 0 },
    wildShape: { form: record.form, normalHp: actor.hp, normalMaxHp: actor.maxHp, normalAc: actor.ac,
      normalBattlefieldSaves: actor.battlefieldSaves, expiresRound: Number.MAX_SAFE_INTEGER, magic: { spell: "true_polymorph", sourceId: actor.id } } };
}

export function resolveFormSpell(state: CombatState, caster: Character, cast: FormSpellInput, character: (id: string) => Character | null | undefined,
  saveModifier: (target: Combatant, ability: Ability) => number, rng: Rng = defaultRng) {
  const fail = (error: string) => ({ ok: false as const, error });
  const source = currentCombatant(state);
  const { spell, targets, reuse } = cast;
  const info = SPELLS[spell];
  if (!state.active || source?.id !== caster.id || !canTakeCombatAction(source) || antimagicAt(state, source.zoneId) || pendingCombatReaction(state) ||
    !controlAllows(state, reuse ? "action" : "spell")) return fail("Wait for an eligible turn.");
  if (reuse ? (spell !== "shapechange" && spell !== "animal_shapes") || source.concentration?.spell !== spell || cast.slotLevel !== undefined
    : Boolean(!canCastInForm(caster, source.wildShape, info) || source.rage || (isSilenced(state, source) && hasVerbalComponent(info, caster)) ||
      !characterSpells(caster).some(({ key }) => key === spell))) return fail("Choose a prepared spell or an active transformation to change.");
  if (spell === "shapechange" && (!cast.sceneConfirmed || source.moonbeamSuppressed)) return fail("Confirm the jade circlet and that the caster has seen this form.");
  if ((spell !== "animal_shapes" && targets.length !== 1) || new Set(targets.map(({ targetId }) => targetId)).size !== targets.length) {
    return fail("Choose a legal number of distinct creatures.");
  }
  const dc = spellSaveDC(caster);
  if (dc === null) return fail("The caster needs a spell save DC.");
  const selections = targets.map((entry) => ({ ...entry, actor: state.combatants.find(({ id }) => id === entry.targetId) }));
  if (selections.some(({ actor, form, willing }) => !actor || !validFormTarget(state, source, actor, spell, reuse) ||
    (spell === "animal_shapes" && !reuse && !willing) ||
    !formOptions(spell, character(actor.id)?.level, actor).some(({ key }) => key === form))) return fail("Choose eligible creatures and forms within the spell’s limits.");
  const budget = spendCombatAction(combatTurn(state), reuse ? undefined : info);
  if (!budget.ok) return budget;
  const arcanum = !reuse && mysticArcanumStatus(caster, info);
  const slot = cast.slotLevel ?? info.level;
  if (!reuse && slot < info.level) return fail(`Use a spell slot of level ${info.level} or higher.`);
  const spent = reuse ? undefined : arcanum ? spendMysticArcanum(caster, info, slot) : spendSpellSlot(caster, slot);
  if (spent && !spent.ok) return spent;
  const hostile = selections.some(({ actor, willing }) => actor?.id !== source.id && !willing && spell !== "animal_shapes");
  const casting = reuse ? source : revealCombatant(breakInvisibility(hostile ? breakSanctuary(source) : source));
  const focus: NonNullable<Combatant["concentration"]> = reuse ? source.concentration! :
    { id: randomId(), spell, targetId: source.id, expiresRound: state.round + info.concentration!.rounds,
      saveModifier: saveModifier(source, "con"), slotLevel: slot };
  let applied = 0;
  const messages: string[] = [];
  const combatants = state.combatants.map((entry) => {
    let actor = entry.id === source.id ? { ...casting, concentration: focus } : entry;
    const selection = selections.find(({ targetId }) => targetId === actor.id);
    if (!selection || !isMonsterKey(selection.form)) return actor;
    if (!reuse && globeBlocks(state, source.zoneId, actor.zoneId, info.level)) {
      messages.push(`${actor.name} is protected by Globe of Invulnerability.`);
      return actor;
    }
    if (info.saveAbility && !selection.willing && actor.id !== source.id) {
      const ward = sanctuaryDefense(state, source, actor, rng, saveModifier(source, "wis"));
      const result = ward && !ward.success ? { success: true, target: actor } : useLegendaryResistance(actor, combatSavingThrow(state, actor, {
        ability: "wis", dc, modifier: saveModifier(actor, "wis") + auraOfProtectionBonus(state, actor), mode: combatSaveMode(actor, "wis", "spell"), rng,
      }));
      actor = result.target;
      if (result.success) {
        messages.push(`${actor.name} resists.`);
        return actor;
      }
    }
    const form = BESTIARY[selection.form];
    applied++;
    messages.push(`${actor.name} becomes ${form.name} (${spell === "shapechange" && reuse ? Math.min(actor.hp, form.hp) : form.hp} HP).`);
    return applyForm(actor, source, form, focus, spell, character(actor.id) ?? undefined, Boolean(reuse));
  }).map((actor) => !reuse && !applied && actor.id === source.id ? { ...actor, concentration: undefined } : actor);
  return { ok: true as const, caster: spent?.character, state: updateGrapples(reconcileSpellConditions({ ...state, turn: budget.turn, combatants })),
    summary: `${source.name} ${reuse ? "uses" : "casts"} ${info.name}. ${messages.join(" ")}` };
}

export function reconcileSpellForms(state: CombatState) {
  if (!state.combatants.some((actor) => actor.wildShape?.magic || formSpells.some((spell) => spell === actor.concentration?.spell))) return state;
  const active = new Set(state.combatants.flatMap((actor) => actor.concentration && canConcentrate(actor) ? [actor.concentration.id] : []));
  let combatants = state.combatants.map((actor) => {
    const shape = actor.wildShape;
    const form = shape?.magic;
    if (!shape || !form?.concentrationId) return actor;
    if (!active.has(form.concentrationId) || actor.withdrawn) return revertWildShape(actor);
    if (state.round < shape.expiresRound) return actor;
    if (form.spell !== "true_polymorph") return revertWildShape(actor);
    return { ...actor, wildShape: { ...shape, magic: { ...form, concentrationId: undefined } } };
  });
  const linked = new Set(combatants.flatMap((actor) => actor.wildShape?.magic?.concentrationId ? [actor.wildShape.magic.concentrationId] : []));
  combatants = combatants.map((actor) => actor.concentration && formSpells.some((spell) => spell === actor.concentration?.spell) &&
    !linked.has(actor.concentration.id) ? { ...actor, concentration: undefined } : actor);
  return { ...state, combatants };
}
