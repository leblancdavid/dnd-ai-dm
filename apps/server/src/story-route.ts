import type { CampaignPlan, NarrativeMemory } from "@dnd/shared";

// A prediction or negated change is not evidence of a physical barrier.
const qualified = (sentence:string) =>
  /\b(?:if|unless|might|could|would|may|never|not|cannot|without|no longer)\b|n['’]t\b/i.test(sentence);

// A route is not a general lock on exploration. Require an authored physical
// opening naming this exit, not just a recommended next stop or a clue.
export function passageGate(plan:CampaignPlan,from:string,to:string,settled:Set<number>) {
  const destination=plan.areas.find(a=>a.id===to)?.name.toLowerCase().replace(/^the /,"");
  if (!destination || plan.length!=="one-off") return;
  // Some saved plans put the zero-based prerequisite on the exit rather
  // than in the mechanism's response. Match only a definite access rule.
  const path=plan.routes.find(r=>r.from===from && r.to===to || r.from===to && r.to===from);
  const gate=path?.description.match(/^(?:the )?[\p{L} ’'-]+ (?:connects(?: both ways)?|opens|is passable|is accessible) (?:only )?(?:once|after) puzzle (\d+) (?:is|has been) (?:solved or bypassed|completed|resolved)[.!]?$/iu);
  if (gate && !qualified(gate[0])) {
    const index=Number(gate[1]);
    const puzzle=plan.preparation?.puzzles[index];
    if (puzzle && (puzzle.areaId===from || puzzle.areaId===to) && !settled.has(index)) return puzzle;
  }
  for (const beat of plan.oneOffRoute ?? []) {
    if (beat.kind!=="puzzle" || settled.has(beat.index)) continue;
    const puzzle=plan.preparation?.puzzles[beat.index];
    const effect=puzzle?.mechanics?.proof?.result.toLowerCase();
    if (puzzle?.areaId!==from || !effect) continue;
    const sentence=effect.split(/(?<=[.!?])\s+/).at(-1)!;
    if (qualified(sentence)) continue;
    const opens=sentence.match(/\b(?:hatch|latch|door|gate|path|passage|way|bridge|walkway) (?:opens|lifts|rises|lowers|is clear|unlocks) (?:toward|into|to) (?:the )?([^.!?]+)[.!?]?$/);
    if (opens?.[1]===destination) return puzzle;
  }
}

export function earlierBattles(plan:CampaignPlan) {
  return (plan.oneOffRoute ?? []).flatMap(b=>b.kind==="combat" &&
    b.index!==plan.mainStory.climax?.encounterIndex ? [b.index] : []);
}

// A guarded path can be identified without guessing which way the party
// meant to go only when it leads to one adjacent downstream route location.
function exitGuard(plan:CampaignPlan,from:string,to:string,memory?:NarrativeMemory) {
  const route=plan.oneOffRoute ?? [];
  for (const [position,beat] of route.entries()) {
    if (beat.kind!=="combat" || memory?.defeatedEncounters?.includes(beat.index)) continue;
    const encounter=plan.encounters[beat.index];
    const passage=encounter?.prep?.aftermath.split(/(?<=[.!?])\s+/)[0] ?? "";
    if (encounter?.areaId!==from || qualified(passage)) continue;
    const opening=passage.match(/^(?:the )?(?:path|way|passage|road|gate|door) (?:is (?:now )?(?:open|clear)|opens)(?: (?:to|into|toward) (?:the )?([^.!?]+))?[.!]?$/i);
    if (!opening || opening[1] && opening[1].toLowerCase()!==plan.areas.find(a=>a.id===to)?.name.toLowerCase().replace(/^the /,"")) continue;
    const next=route.slice(position+1).map(b=>b.kind==="puzzle" ? plan.preparation?.puzzles[b.index]?.areaId :
      plan.encounters[b.index]?.areaId).find(id=>id && id!==from);
    if (next===to) return beat.index;
  }
}

export function guardedExit(plan:CampaignPlan,from:string,to:string,memory?:NarrativeMemory) {
  return exitGuard(plan,from,to,memory)!==undefined;
}

export function guardedApproach(plan:CampaignPlan,area:string,memory:NarrativeMemory|undefined,settled:Set<number>) {
  const pending=nextBattle(plan,memory,settled);
  if (pending===undefined || plan.encounters[pending]?.areaId!==area) return;
  const path=plan.routes.find(r=>(r.from===area || r.to===area) &&
    exitGuard(plan,area,r.from===area ? r.to : r.from,memory)===pending);
  if (path) return plan.encounters[pending];
}

// The immediately preceding station supplies the handoff. Earlier independent
// leads need not have been followed to confront an opponent at this doorway.
export function battleHandoff(plan:CampaignPlan,memory:NarrativeMemory|undefined,settled:Set<number>) {
  let station:number|undefined;
  for (const beat of plan.oneOffRoute ?? []) {
    if (beat.kind==="combat" && !memory?.defeatedEncounters?.includes(beat.index)) {
      if (beat.index===plan.mainStory.climax?.encounterIndex) return;
      return {index:beat.index,waiting:station!==undefined && !settled.has(station) ? plan.preparation?.puzzles[station] : undefined};
    }
    station=beat.kind==="puzzle" ? beat.index : undefined;
  }
}

export function nextBattle(plan:CampaignPlan,memory:NarrativeMemory|undefined,settled:Set<number>) {
  const battle=battleHandoff(plan,memory,settled);
  return battle?.waiting ? undefined : battle?.index;
}

// Co-located stations can have distinct prerequisites. A battle gates the
// station it exposes; a later station can in turn be behind that station.
export function blockedStations(plan:CampaignPlan,memory:NarrativeMemory|undefined,settled:Set<number>) {
  settled=new Set(settled);
  for (const entry of [...memory?.mechanisms ?? [],...memory?.puzzles ?? []])
    if (entry.outcome) settled.add(entry.index);
  const blocked=new Set<number>();
  const barriers=new Set<string>();
  for (const beat of plan.oneOffRoute ?? []) {
    if (beat.kind==="combat") {
      const encounter=plan.encounters[beat.index];
      const aftermath=encounter?.prep?.aftermath.split(/(?<=[.!?])\s+/)[0] ?? "";
      if (encounter && !memory?.defeatedEncounters?.includes(beat.index) && !qualified(aftermath) &&
          /\b(?:(?:expos(?:es|ing)|reveal(?:s|ing))\b[^.!?]{0,80}\b(?:station|mechanism|device|puzzle|controls|selector|panel|board|keys|sockets)|(?:opens?|clears?) (?:the )?(?:way|access))\b/i.test(aftermath))
        barriers.add(encounter.areaId);
    } else if (beat.kind==="puzzle" && !settled.has(beat.index)) {
      const puzzle=plan.preparation?.puzzles[beat.index];
      if (!puzzle) continue;
      if (barriers.has(puzzle.areaId)) blocked.add(beat.index);
      const result=puzzle.mechanics?.proof?.result ?? "";
      if (!qualified(result) && /\b(?:expos(?:es|ing)|reveal(?:s|ing)|opens? (?:the )?way to) (?:the )?(?:next|last|final) (?:station|mechanism|device|puzzle)\b/i.test(result))
        barriers.add(puzzle.areaId);
    }
  }
  return blocked;
}

export function unavailableStations(plan:CampaignPlan|null|undefined,memory:NarrativeMemory|undefined,settled:Set<number>) {
  return plan ? new Set([...settled,...blockedStations(plan,memory,settled)]) : settled;
}
