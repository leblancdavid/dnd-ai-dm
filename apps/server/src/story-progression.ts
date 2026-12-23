import type { CampaignPlan, CampaignProgress, NarrativeMemory } from "@dnd/shared";
import { keyOf } from "./story-intent";
import { beforeBattle } from "./story-readiness";
import { battleHandoff, unavailableStations } from "./story-route";

export function settledPuzzles(memory: NarrativeMemory | undefined, progress: Pick<CampaignProgress, "exploration">) {
  return new Set([
    ...progress.exploration.filter(({ kind }) => kind === "puzzle").map(({ index }) => index),
    ...[...memory?.mechanisms ?? [], ...memory?.puzzles ?? []].filter(({ outcome }) => outcome).map(({ index }) => index),
  ]);
}

// Older plans expressed prerequisites only in trigger prose. Recognize
// explicit prerequisites with a unique matching control, never mere proximity.
export function pendingBattlePuzzle(plan:CampaignPlan, settled:Set<number>) {
  const climax = plan.mainStory.climax;
  if (!climax?.requiredBattle) return;
  const puzzles = plan.preparation?.puzzles ?? [];
  let index = climax.requiredBattle.afterPuzzle;
  if (index === undefined) {
    const trigger = plan.encounters[climax.encounterIndex]?.prep?.trigger ?? "";
    const subject = keyOf(trigger).replace(/^(after|once) /,"");
    const candidates = puzzles.flatMap((p,i) => {
      const named = /^(after|once) /i.test(trigger) && [""," mechanism"].some(suffix =>
        subject.startsWith(`${keyOf(p.title)}${suffix} is solved or bypassed`));
      const signal = /^(after|once) the signal is committed or the runner returns\b/i.test(trigger) &&
        p.mechanics?.moves?.some(m => m.effect === "bypass" && /^send (the )?runner$/i.test(m.action)) &&
        /\bsignal\b/i.test(p.mechanics.orientation ?? "");
      return named || signal ? [i] : [];
    });
    if (candidates.length !== 1) return;
    index = candidates[0];
  }
  if (!settled.has(index)) return puzzles[index];
}

type Target = { encounter: number; areaId: string };
export type Progression =
  | { phase: "exploration" | "aftermath" }
  | Target & { phase: "route-puzzle" | "final-puzzle"; puzzle: number }
  | Target & { phase: "route-battle" | "final-battle" }
  | Target & { phase: "preparation"; choice: NonNullable<ReturnType<typeof beforeBattle>> };

export function contained(plan:CampaignPlan|null|undefined,memory:NarrativeMemory|undefined) {
  const climax=plan?.mainStory.climax;
  const battle=climax?.requiredBattle;
  return !!climax && !!battle?.warning?.containment && memory?.containedEncounter===climax.encounterIndex &&
    (battle.afterPuzzle===undefined || !!memory.mechanisms?.some(m=>m.index===battle.afterPuzzle && m.outcome));
}

export function containmentOption(plan:CampaignPlan,memory:NarrativeMemory,progress:Pick<CampaignProgress,"currentAreaId"|"exploration">,
  audience:string[],suggestions:string[],request:string) {
  const battle=plan.mainStory.climax?.requiredBattle,warning=battle?.warning;
  const option=warning?.containment;
  if(!option || !warning || !battle || !audience.length || option.command!==request ||
      [warning.confront,warning.inspect].includes(request) ||
      !suggestions.includes(request) || !suggestions.includes(warning.confront)) return;
  const step=storyProgression(plan,memory,settledPuzzles(memory,progress),progress.currentAreaId);
  if(step.phase!=="final-battle" || step.areaId!==progress.currentAreaId) return;
  if(battle.afterPuzzle!==undefined) {
    const opening=memory.mechanisms?.find(m=>m.index===battle.afterPuzzle && m.outcome);
    if(!opening || !audience.every(id=>opening.witnesses?.includes(id))) return;
  }
  return {encounter:step.encounter,result:option.result};
}

// The next required step, not an instruction to take it. areaId is the site
// of the step, which can differ from both the current and encounter areas.
// Recompute after travel, a validated move, passage, preparation or victory.
export function storyProgression(plan:CampaignPlan, memory:NarrativeMemory|undefined,
  settled:Set<number>, areaId:string|null|undefined, won=false):Progression {
  const climax=plan.mainStory.climax;
  if (plan.length!=="one-off" || !climax?.requiredBattle) return {phase:"exploration"};
  if (won || contained(plan,memory)) return {phase:"aftermath"};
  const earlier=battleHandoff(plan,memory,settled,areaId ?? undefined);
  const encounter=earlier?.index ?? climax.encounterIndex;
  const waiting=earlier ? earlier.waiting : pendingBattlePuzzle(plan,settled);
  if (waiting) return {phase:earlier ? "route-puzzle" : "final-puzzle",
    encounter, areaId:waiting.areaId, puzzle:plan.preparation!.puzzles.indexOf(waiting)};
  const site=plan.encounters[encounter]?.areaId;
  if (!site) return {phase:"exploration"};
  const target={encounter,areaId:site};
  if (earlier) return {phase:"route-battle",...target};
  const choice=beforeBattle(plan,memory);
  return choice ? {phase:"preparation",...target,choice} : {phase:"final-battle",...target};
}

export function finaleHere(step:Progression, areaId:string|null|undefined) {
  return (step.phase==="preparation" || step.phase==="final-battle") && step.areaId===areaId;
}

export function waitingFor(plan:CampaignPlan,step:Progression) {
  return "puzzle" in step ? plan.preparation?.puzzles[step.puzzle] : undefined;
}

// Solving a device can leave another required device in this room. The
// generic inspection must resolve unambiguously on the resulting board.
export function remainingControls(plan:CampaignPlan,memory:NarrativeMemory|undefined,
  settled:Set<number>,here:string,completed:number) {
  const puzzles=plan.preparation?.puzzles;
  if (puzzles?.[completed]?.areaId!==here) return;
  const after=new Set([...settled,completed]);
  const step=storyProgression(plan,memory,after,here);
  if (!("puzzle" in step) || step.areaId!==here) return;
  const unavailable=unavailableStations(plan,memory,after);
  const available=puzzles.filter((p,i)=>p.areaId===here && !unavailable.has(i));
  if (available.length!==1 || available[0]!==puzzles[step.puzzle] || !available[0].mechanics?.orientation) return;
  return {question:"Do you inspect the remaining controls here or follow up on what just changed?",
    suggestions:["Inspect the controls","Look around"]};
}

export function earlierEncounterHere(step:Progression,areaId:string|null|undefined) {
  if (step.phase==="route-battle" && step.areaId===areaId) return step.encounter;
}

// Private diagnostics only. Never serialize the prepared choices or prose.
export function progressionTrace(step:Progression, here:string|null|undefined) {
  return {here,phase:step.phase,...("encounter" in step && {encounter:step.encounter,target:step.areaId}),
    ...("puzzle" in step && {puzzle:step.puzzle})};
}

export function climaxBlock(step:Progression) {
  switch (step.phase) {
    case "aftermath": return "The final opposition has already been resolved.";
    case "route-puzzle":
    case "route-battle": return "Resolve the earlier route encounter before staging the final battle.";
    case "final-puzzle": return "Finish the prerequisite puzzle or its accepted bypass before staging the final battle.";
    case "preparation": return step.choice.question;
  }
}

// Safe for a public question. A plan's title, cast and trigger aren't evidence
// the party heard them. Refer only to places known to the whole audience.
export function progressionQuestion(plan:CampaignPlan,step:Progression,here:string,knownAreas:readonly string[]) {
  if (!("areaId" in step)) return;
  if (step.areaId!==here) {
    const place=knownAreas.includes(step.areaId) && plan.areas.find(a=>a.id===step.areaId);
    if (!place) return "Which route do you investigate next?";
    return `There’s unfinished business at ${place.name}. Do you return there or investigate here?`;
  }
  if ("puzzle" in step) return "The controls here are still unsettled. Do you examine them or look for another way through?";
  if (step.phase==="preparation") return step.choice.question;
}
