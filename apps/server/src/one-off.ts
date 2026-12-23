import { ONE_OFF_PACING, oneOffPacing, type CampaignPlay, type CampaignPlan, type NarrativeMemory } from "@dnd/shared";

export function draftPacing(hours:keyof typeof ONE_OFF_PACING,deductions:number=hours) {
  const {beats}=ONE_OFF_PACING[hours];
  let puzzles=0,encounters=0;
  let replace=hours-deductions;
  const route=beats.map(beat=>{
    const kind=beat.kind==="puzzle" && replace>0 ? "investigation" : beat.kind;
    if(kind!==beat.kind) replace--;
    return {kind,index:kind==="puzzle" ? puzzles++ : encounters++};
  });
  return {route,puzzles,encounters};
}

/** Only route-owned prose is eligible. The general endings list also contains
 * defeat and conditional branches and is not indexed by route. */
export function publicAftermath(plan:CampaignPlan, route:number) {
  const result=inspectAftermath(plan,route);
  if (typeof result!=="string") return result;
}

export function inspectAftermath(plan:CampaignPlan, route:number) {
  const routes = plan.mainStory.climax?.routes;
  const text = routes?.[route]?.objective?.aftermath?.trim();
  if (!text || !routes || /[\r\n]/.test(text)) return "Supply the image on one line.";
  const reserved=text.match(/\b(?:if|unless|might|could|would|secret|hidden|private|reveal|describe|narrate|show|heroes|players|party|you|your|must decide|depending on|instead of|otherwise)\b/i);
  if (reserved) return `Remove the reserved phrase "${reserved[0]}".`;
  const lines = text.split(/(?<=[.!]) +/);
  if (lines.length > 2 || lines.some(s=>!/^\p{Lu}[\p{L}\p{M} ’',;–—-]+[.!]$/u.test(s))) return "Use capitalized sentences without digits, quotes or internal stops.";
  const [immediate,later] = lines;
  if (later && (/\b(?:hears nothing|never return|password|passphrase|in confidence|unbeknownst|offstage|privately)\b/i.test(text) ||
       /^(?:Later,? )?(?:he|she|they) (?:smiles?|nods?|waits?|looks?|laughs?)(?: again)?[.!]$/i.test(later))) return "Replace private information or a passing gesture with a public change in routine.";
  const names = plan.npcs.map(n=>n.name.trim());
  const startsWith = (name:string) => immediate.startsWith(name+" ") || immediate.startsWith(name+"'s ") || immediate.startsWith(name+"’s ");
  if (!names.some(startsWith) && names.filter(name=>startsWith(name.split(" ")[0])).length !== 1) return "Start with the exact name of a known NPC.";
  if (later && !/^(?:Later|That (?:evening|night|afternoon)|The next (?:day|morning)|By (?:dawn|dusk|morning|nightfall)|At (?:dawn|dusk|sunrise|sunset))\b/.test(later)) return "Begin sentence two with Later,";
  if (routes.some((other,i)=>i !== route && other.objective?.aftermath?.trim().split(/(?<=[.!]) +/)
      .some(line=>lines.includes(line)))) return "A sentence repeats another route. Give this route its own consequence.";
  return {text,later};
}

// Wall time is editorial only. It never advances fictional time or triggers events.
export function activePlayMs(play: CampaignPlay, now = Date.now()) {
  const clock = play.session.playClock;
  if (!clock) return;
  return Math.min(Number.MAX_SAFE_INTEGER,clock.accumulatedMs + (play.session.status === "active" && clock.runningSince !== undefined
    ? Math.max(0,now-clock.runningSince) : 0));
}

export function restoredClock(play:CampaignPlay, exportedAt:number|undefined, now = Date.now()) {
  if (!play.session.playClock || play.session.status !== "active") return play.session.playClock;
  return { accumulatedMs:activePlayMs(play,exportedAt ?? now)!, runningSince:now };
}

export function setPlayClock(play: CampaignPlay, running: boolean, now = Date.now()) {
  if (play.plan?.length !== "one-off") return;
  play.session.playClock = { accumulatedMs: activePlayMs(play,now) ?? 0, runningSince: running ? now : undefined };
}

export function audiencePace(memory:NarrativeMemory|undefined,audience:string[]) {
  const pace = memory?.pace?.find(p => p.witnesses.length === audience.length && audience.every(id => p.witnesses.includes(id)));
  const trail = pace?.trail ?? [];
  const looping = trail.length >= 4 && trail[0] === trail[2] && trail[1] === trail[3];
  const stalled = (pace?.quietTurns ?? 0) >= (looping || pace?.beat==="curiosity" && pace.streak>=2 ? 2 : 3);
  return {looping,stalled,trail,quietTurns:pace?.quietTurns ?? 0};
}

export function oneOffDirection(plan:CampaignPlan, memory:NarrativeMemory|undefined, audience:string[],
  elapsedMs:number|undefined, won:boolean|undefined, waiting:boolean, atClimax:boolean) {
  if (plan.length !== "one-off" || !audience.length) return;
  const {looping,stalled}=audiencePace(memory,audience);
  const budget = plan.oneOffHours && oneOffPacing(plan.oneOffHours,plan.oneOffRoute);
  const remaining = plan.oneOffHours && elapsedMs !== undefined
    ? Math.max(0,plan.oneOffHours*60-Math.floor(elapsedMs/60000)) : undefined;
  const reserve = budget && budget.payoff + (won ? 0 : [...budget.beats].reverse().find(b=>b.kind==="combat")?.minutes ?? 0);
  const late = remaining !== undefined && reserve !== undefined && remaining <= reserve;
  const focus = memory?.finale ? "closure" : won ? "consequences" : waiting ? "prerequisite" :
    atClimax ? "confrontation" : "discovery";
  const direction = focus === "closure" ? "Answer the opening question explicitly. Show who was saved or lost, the price, each hero’s witnessed contribution and one changed routine. Acknowledge unfinished promises as unfinished. No new errands." :
    won ? "The opposition is defeated. Resolve a submitted eligible choice now; otherwise explain the cost of each option once. No new prerequisites." :
    stalled || late ? "Resolve this request first. Cut optional errands. Offer one actionable next step from shared evidence or a visible exit. No automatic travel, hints, costs or commitments." +
      (looping ? " Name what remains to be learned and where. Avoid another round trip to the same two places without a new reason." :
        waiting ? " Point to an accessible source or offer a hint without disclosing it." : "") +
      (late ? " Summarize routine steps already taken. Save room for the confrontation and its aftermath; the clock imposes no fictional penalty." : "") :
    "Give a meaningful discovery or relationship room to breathe; keep routine results short.";
  return {focus,remainingMinutes:remaining,tempo:late ? "compress" : stalled ? "redirect" : "steady",
    repeatedTravel:looping || undefined,direction};
}
