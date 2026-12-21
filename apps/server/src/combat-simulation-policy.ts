import { characterSupplies, type Ability, type Combatant } from "@dnd/shared";
import {
  applyMedicineCheck, combatCheckMode, rollMedicineCheck, stabilizationTargets,
  advanceTurn, BESTIARY, canTakeCombatAction, characterSpells, characterWeapon, combatActionTargets, combatArmorClass, combatSpellSlotLevels,
  combatOutcome, combatTurn, currentCombatant, dashTurn, encounterDestinations, encounterEffectDistance,
  encounterMovementDistance, heal, inspirationDie, inspirationTargets, isMonsterKey, layOnHands, layOnHandsRemaining,
  layOnHandsTargets, lifeAtZero, maxSpellLevelFor, remainingSlots, resolvePlayerMove,
  searchForHidden, spellAreaOrigins, spellAreaTargets, spellRangeFeet, spellTargetCount, spendActionSurge, spendBonusAction,
  spendClassUse, spendCombatAction, spendWeaponAttack, standUp, useSupplies, withCombatantVitality, type Rng, type Spell, type SpellKey,
} from "@dnd/rules-engine";
import type { PlayerPolicy } from "./combat-simulation";
import { buildTools, type ToolContext } from "./tools";
import { encounterTask, finishEncounterTask } from "./encounter-tasks";

const damageCantrips = ["eldritch_blast", "fire_bolt", "sacred_flame", "ray_of_frost", "produce_flame", "vicious_mockery"];
const damageSpells = ["disintegrate", "blight", "guiding_bolt", "magic_missile"];
const areaSpells: SpellKey[] = ["ice_storm", "fireball", "shatter", "burning_hands"];
const canRegainHp = (target: Combatant) => heal(target, 1).hp > target.hp;

export function playHeroTurn(
  context: ToolContext,
  tools: ReturnType<typeof buildTools>,
  policy: PlayerPolicy,
  heroSave: (target: Combatant, ability: Ability) => number,
  rng: Rng,
  spendResourcesEarly = false,
  attemptMedicine = false,
  protect = false,
) {
  const state = () => context.combat!;
  const hero = context.actingCharacter!;
  const actor = () => currentCombatant(state())!;
  const turn = () => combatTurn(state());
  const initialTurn = turn().id;
  const sameTurn = () => turn().id === initialTurn && combatOutcome(state()) === "ongoing";
  const weapon = characterWeapon(hero);
  const spells = characterSpells(hero);
  const known = (key: string) => spells.find((spell) => spell.key === key);
  const livingEnemies = () => state().combatants.filter(({ kind, hp, withdrawn }) => kind === "monster" && hp > 0 && !withdrawn);
  const spellTargets = (spell: Spell) => combatActionTargets(state(), spell).filter((target) =>
    (encounterEffectDistance(state(), actor(), target) ?? 0) <= (spellRangeFeet(spell) ?? 0));
  const reachableEnemies = () => combatActionTargets(state()).filter((target) => target.kind === "monster" &&
    (encounterEffectDistance(state(), actor(), target) ?? 0) <= (weapon.longRange ?? weapon.range ?? 5));
  const threat = (target: Combatant) => target.monsterKind && isMonsterKey(target.monsterKind) ? BESTIARY[target.monsterKind].xp : 0;
  const chooseTarget = (targets: Combatant[]) => {
    if (policy === "dumb") {
      // Rotate equally near targets by turn, so this policy does not incidentally focus fire.
      const distance = (target: Combatant) => encounterEffectDistance(state(), actor(), target) ?? 0;
      const nearest = Math.min(...targets.map(distance));
      const tied = targets.filter((target) => distance(target) === nearest);
      return tied[(state().turnIndex + state().round - 1) % tied.length];
    }
    return [...targets].sort((a, b) => policy === "smart"
      ? a.hp * a.ac - b.hp * b.ac || threat(b) - threat(a)
      : a.hp - b.hp)[0];
  };
  const cast = (spell: Spell, target: { targetId: string } | { zoneId: string }, upcast = false) => {
    if (actor().rage || !spendCombatAction(turn(), spell).ok) return false;
    const current = context.actingCharacter!;
    const rank = current.className === "warlock" ? maxSpellLevelFor("warlock", current.level) : spell.level;
    const available = spell.level === 0 ? undefined
      : spendResourcesEarly && spell.damage ? combatSpellSlotLevels(current, spell).at(-1)
      : spellSlotsForCast(current, rank, upcast);
    if (spell.level > 0 && available === undefined) return false;
    const targets = "targetId" in target && spell.group && spell.group.kind !== "darts"
      ? { targetIds: Array<string>(spell.group.kind === "rays" ? spellTargetCount(spell, hero.level, available ?? 0) : 1).fill(target.targetId) }
      : target;
    const result = tools.cast_spell.resolve({ spell: spell.key, ...targets, slotLevel: available });
    if (!result.ok) throw new Error(`Simulation cast ${spell.key} failed: ${result.error}`);
    return true;
  };

  if (canTakeCombatAction(actor())) {
    const upright = standUp(state(), actor());
    if (upright) context.saveCombat(upright);

    const windThreshold = policy === "smart" ? 0.65 : 0.45;
    if (policy !== "dumb" && hero.className === "fighter" && !hero.supplies?.secondWindSpent &&
      hero.hp <= hero.maxHp * windThreshold && hero.maxHp - hero.hp >= hero.level + 4 && canRegainHp(actor())) {
      const spent = spendBonusAction(turn());
      if (spent.ok) {
        const result = useSupplies(hero, { kind: "second-wind", revision: characterSupplies(hero).revision }, rng);
        if (!result.ok) throw new Error(result.error);
        context.saveCharacter(result.target);
        context.saveCombat({
          ...state(), turn: spent.turn,
          combatants: state().combatants.map((candidate) =>
            candidate.id === hero.id ? withCombatantVitality(candidate, result.target) : candidate),
        });
      }
    }

    if (policy !== "dumb") {
      if (hero.className === "paladin" && layOnHandsRemaining(hero) > 0) {
        const target = layOnHandsTargets(state(), actor()).find((candidate) =>
          (candidate.hp === 0 || (candidate.id === hero.id && candidate.hp <= candidate.maxHp / 4)) && canRegainHp(candidate));
        const recipient = target && context.party.find(({ id }) => id === target.id);
        const spent = spendCombatAction(turn());
        if (target && recipient && spent.ok) {
          const points = Math.min(layOnHandsRemaining(hero), target.maxHp - target.hp, target.hp === 0 ? 5 : hero.level * 2);
          const healed = layOnHands(hero, recipient, points);
          if (!healed.ok) throw new Error(healed.error);
          context.saveCharacter(healed.caster);
          if (recipient.id !== hero.id) context.saveCharacter(healed.target);
          context.saveCombat({
            ...state(), turn: spent.turn,
            combatants: state().combatants.map((candidate) =>
              candidate.id === target.id ? withCombatantVitality(candidate, healed.target) : candidate),
          });
        }
      }
      for (const key of ["healing_word", "cure_wounds"] as const) {
        const spell = known(key);
        if (!spell) continue;
        const injured = spellTargets(spell).filter((target) => target.kind === "pc" &&
          lifeAtZero(target)?.status !== "dead" && (target.hp === 0 ||
            (policy === "smart" && key === "healing_word" && target.hp <= target.maxHp / 4)) && canRegainHp(target));
        const target = injured.sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)[0];
        if (target && cast(spell, { targetId: target.id }, true)) break;
      }
      // After healing options, spend an available action on a nearby ally
      // at risk of dying on the next save. Stabilization never restores HP.
      const patient=attemptMedicine && stabilizationTargets(state(),actor()).find(target=>{
        const life=lifeAtZero(target);
        return life?.status==="dying" && life.failures>0;
      });
      const spent=patient && spendCombatAction(turn());
      if(patient && spent && spent.ok) {
        const roll=rollMedicineCheck(hero,combatCheckMode(actor(),"wis",false,false,state()),rng,0,actor());
        const aid=applyMedicineCheck(patient,roll)!;
        context.saveCombat({...state(),turn:spent.turn,combatants:state().combatants.map(c=>
          c.id===patient.id ? withCombatantVitality(c,aid.target) : c)});
      }
    }

    // A designated helper takes one real action, after emergency care.
    // Only tasks in reach can be attempted. No free movement or free rolls.
    if(protect && sameTurn()) {
      const task=state().layout?.mission?.taskIds.map(id=>encounterTask(state(),actor(),id)).find(Boolean);
      const spent=spendCombatAction(turn());
      if(task && task.kind==="use-object" && spent.ok) {
        const resolved=finishEncounterTask({...state(),turn:spent.turn},actor(),task,false);
        context.saveCombat(resolved.state);
        if(sameTurn()) context.saveCombat(advanceTurn(state(),rng).state);
        return;
      }
    }

    const cantrips = damageCantrips.map(known).filter((spell): spell is Spell => Boolean(spell));
    const fallback = hero.className === "druid" && !cantrips.length ? known("poison_spray") : undefined;
    if (fallback) cantrips.push(fallback);
    const canAttack = () => reachableEnemies().length > 0 ||
      cantrips.some((spell) => spellTargets(spell).some(({ kind }) => kind === "monster"));
    // Close distance one legal path at a time, including movement costs and opportunity attacks.
    const moveTowardEnemies = () => {
      const visited = new Set([actor().zoneId]);
      while (sameTurn() && !canAttack() && actor().zoneId) {
        const enemies = livingEnemies().filter((enemy) => enemy.zoneId && !enemy.hiding?.from.includes(actor().id));
        const distance = (from: string) => Math.min(...enemies.map((enemy) =>
          encounterMovementDistance(state(), actor(), from, enemy.zoneId!)));
        const before = distance(actor().zoneId!);
        const path = encounterDestinations(state(), actor())
          .filter(({ zoneId, moveCost, movement }) => !visited.has(zoneId) && moveCost <= movement && distance(zoneId) < before)
          .sort((a, b) => distance(a.zoneId) - distance(b.zoneId))[0];
        if (!path) break;
        visited.add(path.zoneId);
        const moved = resolvePlayerMove(state(), actor(), path.zoneId, rng, context.difficulty, heroSave);
        if (!moved.ok) throw new Error(`Simulation move failed: ${moved.error}`);
        context.saveCombat(moved.state);
      }
    };
    moveTowardEnemies();
    if (!sameTurn()) return;

    if (policy !== "dumb") {
      const bonus = spendBonusAction(turn());
      if (bonus.ok && hero.className === "barbarian" && !actor().rage && reachableEnemies().length) {
        const updated = spendClassUse(context.actingCharacter!, "rage");
        if (updated) {
          context.saveCharacter(updated);
          context.saveCombat({
            ...state(), turn: bonus.turn,
            combatants: state().combatants.map((candidate) => candidate.id === hero.id
              ? { ...candidate, rage: { expiresRound: state().round + 10, persistent: hero.level >= 15,
                ...(hero.level >= 11 && { relentless: true as const }) }, concentration: undefined }
              : candidate),
          });
        }
      }
      if (bonus.ok && hero.className === "bard" && livingEnemies().length > 1) {
        const ally = inspirationTargets(state(), actor()).find(({ id }) => {
          const sheet = context.party.find((candidate) => candidate.id === id);
          return sheet && !characterSpells(sheet).some(({ level, resolution }) => level === 0 && (resolution === "attack" || resolution === "save"));
        });
        const updated = ally && spendClassUse(context.actingCharacter!, "inspiration");
        if (ally && updated) {
          context.saveCharacter(updated);
          context.saveCombat({
            ...state(), turn: bonus.turn,
            combatants: state().combatants.map((candidate) => candidate.id === ally.id
              ? { ...candidate, inspiration: { sides: inspirationDie(hero.level), expiresRound: state().round + 100 } }
              : candidate),
          });
        }
      }
      if (policy === "smart" && !actor().concentration) {
        const spell = known("hold_monster") ?? known("hold_person");
        const target = spell && spellTargets(spell).filter(({ kind, hp }) => kind === "monster" && hp >= 25)
          .sort((a, b) => threat(b) - threat(a))[0];
        if (spell && target) cast(spell, { targetId: target.id });
      }
      for (const key of areaSpells) {
        const spell = known(key);
        if (!spell) continue;
        const zones = spellAreaOrigins(state(), actor(), spell).map(({ id }) => ({
          id, targets: spellAreaTargets(state(), id, spell),
        })).filter(({ targets }) => targets.every((target) => target.kind === "monster") &&
          (targets.length >= (policy === "smart" ? 2 : 3) || (spendResourcesEarly && targets.some(({ hp }) => hp >= 12))))
          .sort((a, b) => b.targets.length - a.targets.length);
        if (zones[0] && cast(spell, { zoneId: zones[0].id })) break;
      }
      for (const key of damageSpells) {
        const spell = known(key);
        if (!spell) continue;
        const target = chooseTarget(spellTargets(spell).filter(({ kind }) => kind === "monster"));
        // An explicit decision to commit resources overrides the usual
        // conservation threshold, even against a group of fragile enemies.
        if (target && (spendResourcesEarly && livingEnemies().length>1 || target.hp >= (policy === "smart" ? 7 : 12)) &&
          cast(spell, { targetId: target.id }, policy === "smart" && target.hp >= 24)) break;
      }
    }
    if (!sameTurn()) return;
    for (const spell of cantrips) {
      const target = chooseTarget(spellTargets(spell).filter(({ kind }) => kind === "monster"));
      if (target && cast(spell, { targetId: target.id })) break;
    }

    while (sameTurn()) {
      const target = chooseTarget(reachableEnemies());
      if (!target) break;
      if (!spendWeaponAttack(turn(), hero).ok) {
        if (policy === "dumb" || turn().actionSurged || !turn().weaponAttacks ||
          (!spendResourcesEarly && livingEnemies().length === 1 && target.hp < (policy === "smart" ? 7 : 12))) break;
        const surged = spendActionSurge(context.actingCharacter!);
        if (!surged) break;
        context.saveCharacter(surged);
        context.saveCombat({ ...state(), turn: { ...turn(), actionSurged: true } });
      }
      const attack = { attackerId: hero.id, targetId: target.id };
      const reckless = hero.className === "barbarian" && hero.level >= 2 && policy === "smart" &&
        actor().rage && !turn().weaponAttacks && weapon.ability === "str" && !weapon.range;
      const weaponTools = reckless ? buildTools(context, undefined, false, { weaponAttack: { reckless: true } }) : tools;
      const result = weaponTools.attack.resolve(attack);
      if (!result.ok) throw new Error(`Simulation weapon attack failed: ${result.error}`);
      const pending = turn().pendingAttack;
      if (pending) {
        const gap = combatArmorClass(state(), target, actor()) - pending.attack.total;
        const spend = pending.attack.natural !== 1 && pending.attack.natural !== 20 && gap > 0 && gap <= (actor().inspiration?.sides ?? 0);
        const resolved = buildTools(context, undefined, false, {
          weaponAttack: { inspiration: { id: pending.id, spend } },
        }).attack.resolve(attack);
        if (!resolved.ok) throw new Error(`Simulation inspired attack failed: ${resolved.error}`);
      }
    }

    if (sameTurn() && !turn().action) {
      const spent = spendCombatAction(turn());
      if (spent.ok) {
        if (livingEnemies().some((enemy) => enemy.hiding?.from.includes(hero.id))) {
          const search = searchForHidden(state(), actor(), rng);
          context.saveCombat({ ...search.state, turn: spent.turn });
        } else if (state().layout) {
          context.saveCombat({ ...state(), turn: dashTurn(spent.turn) });
          moveTowardEnemies();
        }
      }
    }
  }
  if (sameTurn()) context.saveCombat(advanceTurn(state(), rng).state);
}

function spellSlotsForCast(character: NonNullable<ToolContext["actingCharacter"]>, rank: number, upcast: boolean) {
  for (let level = rank; level <= (upcast ? maxSpellLevelFor(character.className, character.level) : rank); level++) {
    if (remainingSlots(character, level) > 0) return level;
  }
  return undefined;
}
