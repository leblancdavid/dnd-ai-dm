import { playerToolEvent, privateConstruction, privateEnvironment, privateRecovery,
  type ChatMessage, type CombatState, type ExplorationSpellEffect } from "@dnd/shared";
import { canUseWebSense, creatureType, divineSenseReadings, monsterStats, partySide } from "@dnd/rules-engine";

export function playerCombat(combat: CombatState | null, heroId?: string | null): CombatState | null {
  if (!combat) return null;
  if (heroId !== undefined && combat.travel?.some(t => t.characterId === heroId && !t.aware)) return null;
  const observer = combat.combatants.find(fighter => fighter.id === heroId);
  const pending = combat.pendingReaction;
  return {
    ...combat,
    ...(combat.layout && { layout: { ...combat.layout,
      tasks: combat.layout.tasks?.map(task => ({ ...task, dc: undefined })),
      divineSenseSites: undefined,
    } }),
    ...((combat.turn?.metamagic?.heightenedTargetId || combat.turn?.metamagic?.carefulIds) && {
      turn: { ...combat.turn, metamagic: { ...combat.turn.metamagic, heightenedTargetId: undefined, carefulIds: undefined } },
    }),
    ...((pending?.kind === "cutting-words" || pending?.kind === "protection") &&
      { pendingReaction: heroId === pending.targetId ? { ...pending, passed: undefined } : undefined }),
    ...(pending?.kind === "cutting-words-area" && {
      pendingReaction: heroId === pending.targetId ? { ...pending, passed: undefined,
        areaCast: { ...pending.areaCast, targets: [], completed: [] } } : undefined,
    }),
    ...(pending?.kind === "hellish-rebuke" && pending.empowered && heroId !== pending.targetId && {
      pendingReaction: { ...pending, empowered: { ...pending.empowered, dice: [] } },
    }),
    ...(pending?.kind === "save" && pending.playerBurst && {
      pendingReaction: { ...pending, playerBurst: pending.playerBurst.kind === "direct"
        ? { ...pending.playerBurst, dice: [] } : pending.playerBurst.kind !== "focus"
         ? { ...pending.playerBurst, targets: [], completed: [], dice: [],
            ...(pending.playerBurst.kind === "group" ? { selected: [] } : { sculptedIds: undefined, carefulIds: undefined }) }
        : { ...pending.playerBurst, rays: undefined, hits: pending.playerBurst.hits.filter(hit => hit.targetId === pending.targetId) } },
    }),
    ...(pending?.kind === "save" && pending.hazard && {
      pendingReaction: { ...pending, hazard: { ...pending.hazard, hits: [] } },
    }),
    ...(pending?.kind === "save" && pending.fallFocus && {
      pendingReaction: { ...pending, fallFocus: { ...pending.fallFocus,
        hits: pending.fallFocus.hits.filter(hit => hit.targetId === pending.targetId) } },
    }),
    ...(pending?.kind === "save" && pending.monsterSave?.kind === "spell" && {
      pendingReaction: { ...pending, monsterSave: { ...pending.monsterSave, dice: [] } },
    }),
    ...(pending?.kind === "save" && pending.monsterSave?.kind === "area" && {
      pendingReaction: { ...pending, monsterSave: { ...pending.monsterSave, dice: [], targets: [], completed: [] } },
    }),
    ...(pending?.kind === "save" && pending.monsterSave?.kind === "breath" && {
      pendingReaction: { ...pending, monsterSave: { ...pending.monsterSave, aimId: pending.targetId,
        toward: undefined, dice: [], targets: [], completed: [] } },
    }),
    ...(pending?.kind === "save" && pending.monsterSave?.kind === "concentration" && {
      pendingReaction: { ...pending, monsterSave: { ...pending.monsterSave, areaHits: undefined } },
    }),
    // An unresolved area spell can include hidden creatures and their save bonuses.
    ...(pending?.kind === "save" && pending.initialSpell && {
      pendingReaction: { ...pending, initialSpell: {
        ...pending.initialSpell, casterSave: 0, targets: pending.initialSpell.targets.filter(t => t.id === pending.targetId),
      } },
    }),
    storyClimax: undefined,
    storyEncounter: undefined,
    divineSenseReadings: divineSenseReadings(combat, heroId),
    travel: combat.travel?.filter(({ aware, characterId }) => aware && (heroId === undefined || heroId === characterId)),
    combatants: combat.combatants.map((fighter) => {
       if (partySide(fighter)) {
        const grapple = fighter.grapple;
        return { ...fighter, ...(grapple && "escapeDc" in grapple && { grapple: { ...grapple, escapeDc: 0 } }),
          pendingInitiative: fighter.id === heroId ? fighter.pendingInitiative : undefined };
      }
      const stats = monsterStats(fighter);
      if (fighter.hiding && (!heroId || fighter.hiding.from.includes(heroId))) {
        const sensed = observer && canUseWebSense(combat, observer, fighter);
        // Web Sense gives this observer the zone; the rest of the hidden record stays private.
        return { id: fighter.id, kind: fighter.kind, name: sensed ? "Sensed creature" : "Hidden foe",
          ...(sensed && { zoneId: fighter.zoneId }), hp: 1, maxHp: 1, ac: 0, initiative: 0,
          conditions: [], hiding: { stealth: 0, from: heroId ? [heroId] : [] } };
      }
      // Keep eligibility and the readiness band available to the client-side action picker.
      const hp = fighter.hp <= 0 ? 0 : fighter.hp >= fighter.maxHp ? 4 : fighter.hp <= fighter.maxHp / 4 ? 1 : 2;
      return {
        ...fighter, hp, maxHp: 4, ac: 0, initiative: 0,
        visibleHumanoid: creatureType(fighter) === "humanoid" ? true : undefined,
        monsterKind: undefined, monsterSlotsUsed: undefined, passivePerception: undefined,
         breathSpent: undefined, teleportSpent: undefined, temporaryHp: undefined, heroism: undefined,
         ghostKey: undefined, possessionImmunity: undefined, possessionImmunityExpiry: undefined,
        spellConditions: fighter.spellConditions?.map((effect) => ({ ...effect, saveModifier: 0 })),
        hiding: fighter.hiding && { ...fighter.hiding, stealth: 0 },
         size: stats?.size, shedsLight: stats?.illumination,
         formLimitXp: monsterStats({ ...fighter, wildShape: undefined })?.xp,
        meleeReaches: stats && !stats.harmless ? [stats.meleeReach ?? 5, ...(stats.alternateMelee ?? []).map(({ meleeReach }) => meleeReach)] : [],
      };
    }),
  };
}

export function playerExplorationSpell(effect: ExplorationSpellEffect): ExplorationSpellEffect {
  return { ...effect, influence: undefined, affectedNames: undefined, truthBoundNames: undefined,
    auraSubjects: undefined, geasViolationDay: undefined, memoryCommitted: undefined, sceneMagic: undefined, sceneMagicState: undefined,
    environment: privateEnvironment(effect.environment) ? undefined : effect.environment, demiplaneId: undefined,
    planar: undefined, chestState: undefined, dreamStatus: undefined, jarState: undefined,
    recovery: privateRecovery(effect.recovery) ? undefined : effect.recovery,
    construction: privateConstruction(effect.construction) ? undefined : effect.construction };
}

export function playerMessage(message: ChatMessage): ChatMessage {
  return { ...message, toolEvents: message.toolEvents.map((event) => playerToolEvent(event)) };
}
