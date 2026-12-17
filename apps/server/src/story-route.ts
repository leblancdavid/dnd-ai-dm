import type { CampaignPlan, NarrativeMemory } from "@dnd/shared";

// A route is not a general lock on exploration. Require an authored physical
// opening naming this exit, not just a recommended next stop or a clue.
export function passageGate(plan:CampaignPlan,from:string,to:string,settled:Set<number>) {
  const destination=plan.areas.find(a=>a.id===to)?.name.toLowerCase().replace(/^the /,"");
  if (!destination || plan.length!=="one-off") return;
  for (const beat of plan.oneOffRoute ?? []) {
    if (beat.kind!=="puzzle" || settled.has(beat.index)) continue;
    const puzzle=plan.preparation?.puzzles[beat.index];
    const effect=puzzle?.mechanics?.proof?.result.toLowerCase();
    if (puzzle?.areaId!==from || !effect) continue;
    const opens=effect.match(/\b(?:hatch|latch|door|gate|path|passage|way|bridge|walkway) (?:opens|lifts|rises|lowers|is clear|unlocks) (?:toward|into|to) (?:the )?([^.!?]+)[.!?]?$/);
    if (opens?.[1]===destination) return puzzle;
  }
}

export function earlierBattles(plan:CampaignPlan) {
  return (plan.oneOffRoute ?? []).flatMap(b=>b.kind==="combat" &&
    b.index!==plan.mainStory.climax?.encounterIndex ? [b.index] : []);
}

// A guarded path can be identified without guessing which way the party
// meant to go only when it leads to one adjacent downstream route location.
export function guardedExit(plan:CampaignPlan,from:string,to:string,memory?:NarrativeMemory) {
  const route=plan.oneOffRoute ?? [];
  for (const [position,beat] of route.entries()) {
    if (beat.kind!=="combat" || memory?.defeatedEncounters?.includes(beat.index)) continue;
    const encounter=plan.encounters[beat.index];
    if (encounter?.areaId!==from || !/^(?:the )?(?:path|way|passage|road|gate|door) (?:is (?:now )?(?:open|clear)|opens)\b/i.test(encounter.prep?.aftermath ?? "")) continue;
    const next=route.slice(position+1).map(b=>b.kind==="puzzle" ? plan.preparation?.puzzles[b.index]?.areaId :
      plan.encounters[b.index]?.areaId).find(id=>id && id!==from);
    if (next===to) return true;
  }
  return false;
}

export function nextBattle(plan:CampaignPlan,memory:NarrativeMemory|undefined,settled:Set<number>) {
  for (const beat of plan.oneOffRoute ?? []) {
    if (beat.kind==="puzzle" && !settled.has(beat.index)) return;
    if (beat.kind==="combat" && !memory?.defeatedEncounters?.includes(beat.index))
      return beat.index===plan.mainStory.climax?.encounterIndex ? undefined : beat.index;
  }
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
      if (encounter && !memory?.defeatedEncounters?.includes(beat.index) && !/\b(if|unless|might|could|would)\b/i.test(aftermath) &&
          /\b(?:expos(?:es|ing)|reveal(?:s|ing)|(?:opens?|clears?) (?:the )?(?:way|access))\b/i.test(aftermath))
        barriers.add(encounter.areaId);
    } else if (beat.kind==="puzzle" && !settled.has(beat.index)) {
      const puzzle=plan.preparation?.puzzles[beat.index];
      if (!puzzle) continue;
      if (barriers.has(puzzle.areaId)) blocked.add(beat.index);
      if (/\b(?:expos(?:es|ing)|reveal(?:s|ing)|opens? (?:the )?way to) (?:the )?(?:next|last|final) (?:station|mechanism|device|puzzle)\b/i.test(puzzle.mechanics?.proof?.result ?? ""))
        barriers.add(puzzle.areaId);
    }
  }
  return blocked;
}

export function unavailableStations(plan:CampaignPlan|null|undefined,memory:NarrativeMemory|undefined,settled:Set<number>) {
  return plan ? new Set([...settled,...blockedStations(plan,memory,settled)]) : settled;
}
