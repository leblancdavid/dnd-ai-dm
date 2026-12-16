import {
  ExplorationSpellCastSchema, type CampaignPlan, type CampaignPlayView, type Character,
  type NarrativeMemory, type PartyScenes, type SkillCheckRound,
} from "@dnd/shared";
import { characterSpells } from "@dnd/rules-engine";
import { z } from "zod";
import { recallScene, viewpoint } from "./story-memory";
import { availableRoutes, openAction, settledPuzzles, superseded } from "./story-state";

type Progress = CampaignPlayView["progress"];

/** Index the existing prep, without inferring an arrival, discovery or puzzle attempt. */
export function turnBrief(plan: CampaignPlan, progress: Progress, scene?: PartyScenes[number],
  memory?: NarrativeMemory, party: Character[] = [], battleWon?: boolean) {
  const { storyStages, quests, exploration } = progress;
  const index = storyStages?.findIndex((stage) => stage !== "resolved") ?? -1;
  const act = plan.mainStory.milestones[index];
  const area = plan.areas.find(({ id, name }) => scene
    ? name.toLowerCase() === scene.location.trim().toLowerCase()
    : id === progress.currentAreaId);
  const quest = quests.find(({ id, status }) => id === progress.pinnedQuestId && status === "active")
    ?? quests.find(({ status }) => status === "active");
  const view = viewpoint(plan, progress.currentAreaId, party, scene);
  const recalled = memory && recallScene(memory, view);
  const resolved = [...settledPuzzles(memory, progress)];
  const visible = (witnesses: string[]) => view.witnesses.length > 0 && view.witnesses.every((id) => witnesses.includes(id));
  const puzzles = plan.preparation?.puzzles.flatMap((puzzle, index) =>
    puzzle.areaId === area?.id && !resolved.includes(index) ? [{ index, title: puzzle.title }] : []);
  if (recalled) {
    // Keep detailed evidence local; resolved indices above apply across the whole world.
    recalled.puzzles = recalled.puzzles.filter(({ index }) => puzzles?.some((item) => item.index === index));
  }
  return [
    "## Private turn brief",
    "Use as a lookup, not a script. Of the background developments, only due events are new. Show the remaining effects of past events, never replay the original actions. Mention a settled bypass cost again only when it takes effect.",
    JSON.stringify({
      location: scene?.location ?? area?.name,
      dramaticPurpose: area?.scene,
      localAgendas: plan.npcs.flatMap(({ areaId, agenda }, npc) =>
        area && areaId === area.id && agenda ? [{ npc, ...agenda }] : []),
      requiredBattle: battleWon === undefined ? undefined : battleWon
        ? "Won. Carry the victory forward. Do not start it again."
        : "Not won. No successful ending yet. Failure or abandonment remains possible.",
      remembered: recalled,
      currentFacts: memory?.world?.slice(0, 12).map(({ subject, version, quote, witnesses }) => ({ subject, version, quote, known: visible(witnesses) })),
      people: memory?.relationships?.filter(({ npc, facet }) => plan.npcs[npc]?.areaId === area?.id ||
        ["availability", "location", "promise"].includes(facet)).slice(0, 12)
        .map(({ witnesses, ...entry }) => ({ ...entry, known: visible(witnesses), outdatedBelief: superseded(memory, entry.quote) || undefined })),
      mechanisms: memory?.mechanisms?.filter(({ index }) => plan.preparation?.puzzles[index]?.areaId === area?.id)
        .map((item) => superseded(memory, item.progress) ? { ...item, progress: undefined } : item),
      due: memory?.developments?.flatMap(({ index, shown }) => {
        const change = plan.preparation?.developments?.[index];
        return !shown && change && change.areaId === area?.id && !superseded(memory, change.change)
          ? [{ index, change: change.change, npc: change.npc }] : [];
      }),
      outstanding: memory?.actions?.filter((action) => openAction(action) && view.witnesses.includes(action.playerId) &&
        (action.location === view.location || action.status === "interrupted")).slice(0, 12),
      eligibleEndings: battleWon === false || storyStages?.slice(0, -1).some((stage) => stage !== "resolved") ? [] : availableRoutes(plan, memory, storyStages ?? [], progress)?.map((route) =>
        ({ index: plan.mainStory.climax?.routes?.indexOf(route), ...route })),
      journal: quest && { title: quest.title, lastUpdate: quest.updates?.filter(({ text }) => !superseded(memory, text)).at(-1)?.text },
      milestone: act && { index, stage: storyStages?.[index], objective: act.objective,
        evidenceSource: !storyStages?.[index] || storyStages[index] === "lead" ? act.clue?.discovery : undefined },
      localPuzzleReferences: puzzles?.length ? puzzles : undefined,
      resolvedPuzzleIndices: resolved.length ? resolved : undefined,
    }),
  ].join("\n");
}

/** Keep array positions stable for tools and journals. Distant locations retain a routing index. */
export function sceneBlueprint(plan: CampaignPlan, progress: Progress, scene?: PartyScenes[number], recent = "",
  encounters: unknown[] = plan.encounters) {
  const local = plan.areas.find(({ id, name }) => scene
    ? name.toLowerCase() === scene.location.trim().toLowerCase() : id === progress.currentAreaId);
  const act = progress.storyStages?.findIndex((stage) => stage !== "resolved") ?? -1;
  const focus = new Set([local?.id, plan.mainStory.milestones[act]?.areaId]);
  const text = recent.toLowerCase();
  for (const area of plan.areas) if (text.includes(area.name.toLowerCase())) focus.add(area.id);
  for (const { from, to } of plan.routes) {
    if (from === local?.id) focus.add(to);
    if (to === local?.id) focus.add(from);
  }
  if (!local && act < 0) return { ...plan, encounters };
  const prep = plan.preparation;
  return {
    ...plan,
    areas: plan.areas.map(({ id, name, pronunciation, scene: _scene, ...area }) => focus.has(id) ? { id, name, ...area } : { id, name }),
    npcs: plan.npcs.map(({ areaId, name, role, pronunciation, agenda, ...npc }) =>
      focus.has(areaId) || text.includes(name.toLowerCase()) ? { areaId, name, role, ...npc } : { areaId, name, role }),
    mainStory: {
      ...plan.mainStory,
      milestones: plan.mainStory.milestones.map((item, i) =>
        i === act || focus.has(item.areaId) ? item : { areaId: item.areaId, objective: item.objective }),
    },
    encounters: plan.encounters.map((item, i) => focus.has(item.areaId) || i === plan.mainStory.climax?.encounterIndex
      ? encounters[i] : { areaId: item.areaId, kind: item.kind, objective: item.objective, trigger: item.prep?.trigger }),
    sideStories: plan.sideStories.filter(({ areaId }) => focus.has(areaId)),
    preparation: prep && {
      ...prep,
      developments: undefined,
      puzzles: prep.puzzles.map((item) => item.areaId === local?.id ? item : { areaId: item.areaId, title: item.title }),
      traps: prep.traps.map((item) => focus.has(item.areaId) ? item : { areaId: item.areaId, title: item.title }),
      rewards: prep.rewards.map((item) => focus.has(item.areaId) ? item : { areaId: item.areaId, title: item.title }),
    },
  };
}

/** Bind results to actors here so a continuation doesn't need to join seat IDs across logs. */
export function roundBrief(
  actions: (SkillCheckRound["actions"][number] & { characterId: string })[],
  recordedChecks: SkillCheckRound["results"],
  party: Character[],
  memory?: NarrativeMemory,
) {
  return JSON.stringify({
    simultaneous: actions.length > 1
      ? "Check for competing uses of one object. Resolve in causal order. Never assume extra material, time or capacity to make both work. If order matters and is unknown, ask before the irreversible step."
      : undefined,
    actions: actions.map((action, index) => {
      const previous = memory?.actions?.find((entry) => action.actionId === entry.actionId && !openAction(entry));
      if (previous) return { index, hero: party.find(({ id }) => id === action.characterId)?.name,
        ruling: "Already complete. Do not repeat or record.", evidence: previous.evidence };
      const checks = recordedChecks.filter(({ playerId }) => playerId === action.playerId);
      const planned = action.plannedCheck;
      return {
        index,
        ...action,
        hero: party.find(({ id }) => id === action.characterId)?.name,
        recordedChecks: checks.map(({ summary }) => summary),
        ruling: checks.length ? "Use recorded results; do not reroll"
          : planned ? "Request planned check unless circumstances changed"
          : planned === null ? "Resolve directly unless circumstances changed" : "Adjudicate intent",
      };
    }),
  });
}

const combatOnly = new Set([
  "attack", "spawn_monster", "next_turn", "end_combat", "request_feather_fall", "record_prismatic_layer",
  "use_form_spell", "use_battlefield_magic", "use_defensive_magic", "cast_summon", "order_summons", "sustain_spell",
]);

// Compile from the same discriminators the engine validates, including multi-spell variants.
const spellGroups = ["construction", "travel", "influence", "environment", "planar", "recovery", "sceneMagic", "summoning"] as const;
const variants = spellGroups.map((field) => ({
  field,
  choices: ExplorationSpellCastSchema.shape[field].unwrap().options.map((option) => ({
    option, keys: option.shape.spell instanceof z.ZodEnum ? option.shape.spell.options : [...option.shape.spell.values],
  })),
}));

function castingSchema(schema: z.ZodObject, known: Set<string>) {
  const fields: z.ZodRawShape = ExplorationSpellCastSchema.shape;
  const relevant = { ...fields };
  for (const { field, choices } of variants) {
    const options = choices.filter(({ keys }) => keys.some((key) => known.has(key))).map(({ option }) => option);
    if (!options.length) delete relevant[field];
    else relevant[field] = z.union(options).optional();
  }
  return schema.omit({ wishDuplicate: true }).extend({
    spell: z.enum([...known]),
    explorationSpell: z.object(relevant).optional(),
  });
}

/** A successful start_combat ends the model turn. Initiative tools are only needed on later turns. */
export function turnTools(tools: Record<string, unknown>, inCombat: boolean, party: Character[], progress?: Progress) {
  if (inCombat) return tools;
  const available = Object.fromEntries(Object.entries(tools).filter(([name]) => !combatOnly.has(name)));
  const cast = available.cast_spell;
  if (!cast || typeof cast !== "object" || !("inputSchema" in cast) || !(cast.inputSchema instanceof z.ZodObject)) {
    return available;
  }
  const known = new Set<string>(party.flatMap((hero) => characterSpells(hero).map(({ key }) => key)));
  if (known.has("wish")) return available;
  if (!known.size) delete available.cast_spell;
  else available.cast_spell = { ...cast, inputSchema: castingSchema(cast.inputSchema, known) };

  // Allow follow-ups for spells cast this turn as well as persistent effects from earlier turns.
  const usable = new Set([...known, ...(progress?.explorationSpells?.map(({ spell }) => spell) ?? [])]);
  if (!usable.has("arcane_eye")) delete available.move_arcane_eye;
  if (!usable.has("detect_thoughts")) delete available.probe_detect_thoughts;
  if (!usable.has("magic_mouth") && !usable.has("arcane_lock")) delete available.activate_scene_ward;
  if (!usable.has("tree_stride") && !usable.has("wind_walk")) delete available.activate_travel_spell;
  const groups = new Set(variants.filter(({ choices }) =>
    choices.some(({ keys }) => keys.some((key) => usable.has(key)))).map(({ field }) => field));
  if (!groups.has("influence") && !usable.has("project_image") && !usable.has("zone_of_truth")) delete available.resolve_influence_spell;
  if (!groups.has("environment") && !progress?.demiplanes?.length) delete available.resolve_environment_spell;
  if (!groups.has("sceneMagic")) delete available.resolve_scene_magic;
  if (!groups.has("summoning")) delete available.resolve_summon_journal;
  if (!groups.has("planar")) delete available.resolve_planar_spell;
  if (!groups.has("recovery") && !progress?.spellCompanions?.length) delete available.resolve_recovery_spell;
  return available;
}
