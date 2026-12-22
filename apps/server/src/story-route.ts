import type { CampaignPlan, Character, NarrativeMemory, SkillCheckRound } from "@dnd/shared";
import { lifeAtZero } from "@dnd/rules-engine";
import { characterNarrationName } from "./story-narration";
import { directedAppeal, encounterExit, preparedRequest, openingRequest, passageDecision, passageId, passageTerms, warningAppeal } from "./story-passage";

// Whole-party travel is one edge. A passenger needs explicit authorization
// on this leg, even if the same group carried them on the previous one.
export function travelParty(party:Character[],carriedHeroIds:string[]=[],minutes=0) {
  const heroes=party.filter(h=>h.playerId);
  const walking=heroes.filter(h=>h.hp>0);
  const passengers=heroes.filter(h=>h.hp<=0);
  const names=(list:Character[])=>list.map(h=>characterNarrationName(h,party)).join(" and ");
  if (passengers.length && !walking.some(h=>!h.supplies?.contactMadness))
    return {error:"A conscious party member must be able to carry the others."};
  // Advancing minutes cannot silently skip a dying passenger's turns.
  const dying=passengers.filter(h=>lifeAtZero(h)?.status==="dying");
  if(minutes>0 && dying.length)
    return {error:`${names(dying)} ${dying.length===1?"is":"are"} still dying. Give first aid or healing before travelling. A conscious hero can try “Stabilize ${dying[0].name}” (DC 10 Medicine).`};
  if (passengers.length!==carriedHeroIds.length || passengers.some(h=>!carriedHeroIds.includes(h.id)))
    return {error:passengers.length ? `To travel together, carry ${names(passengers)} on this leg.` : "Check who needs carrying before travelling."};
  return {walkers:names(walking),verb:walking.length===1 ? "travels" : "travel together",
    carrying:passengers.length ? `, carrying ${names(passengers)}` : ""};
}

// Commit only after the travel command succeeds. A permission is local,
// and neither holding a control nor owning a prop orders it transported.
export function moveCargo(memory:NarrativeMemory|undefined,party:Character[],from:string,to:string) {
  for (const c of memory?.custody ?? []) {
    delete c.permission;
    if (c.areaId!==from || c.mode!=="carrying" || !c.holderId) continue;
    const carrier=party.find(h=>h.id===c.holderId && h.hp>0 && !h.supplies?.contactMadness);
    if (carrier?.playerId && c.witnesses.includes(carrier.playerId)) c.areaId=to;
  }
}

// A prediction or negated change is not evidence of a physical barrier.
const qualified = (sentence:string) =>
  /\b(?:if|unless|might|could|would|may|never|not|cannot|without|no longer)\b|n['’]t\b/i.test(sentence);

export function openedDestination(effect:string) {
  const sentence=effect.toLowerCase().split(/(?<=[.!?])\s+/).at(-1)!;
  if (qualified(sentence)) return;
  // A successful opening may also say which backup supply survived.
  // Don't discard arbitrary trailing clauses: another exit or a collapse
  // must not turn into an unambiguous travel invitation.
  const opening=sentence.replace(/(?:,? and the |, leaving the )[\p{L} ’'-]+? (?:remains? )?(?:intact|whole|unused)[.!]?$/u,"");
  const match=opening.match(/\b(?:(?:hatch|latch|door|doorway|gate|path|track|trail|route|exit|barrier|passage|way|bridge|walkway|crossing|shutter|panel|arch|screen) (?:opens|lifts|rises|lowers|is clear|unlocks)|doors open|(?:screen|shutter|gate|panel) opens (?:a|the) (?:path|door|passage|way)) (?:toward|into|to) (?:the )?([^.!?]+)[.!?]?$/u);
  return match?.[1].replace(/^(?:runner )?path to (?:the )?/,"");
}

// A route is not a general lock on exploration. Require an authored physical
// opening naming this exit, not just a recommended next stop or a clue.
export function passageGate(plan:CampaignPlan,from:string,to:string,settled:Set<number>) {
  const destination=plan.areas.find(a=>a.id===to)?.name.toLowerCase().replace(/^the /,"");
  if (!destination || plan.length!=="one-off") return;
  // Some saved plans put the zero-based prerequisite on the exit rather
  // than in the mechanism's response. Match only a definite access rule.
  const path=plan.routes.find(r=>r.from===from && r.to===to || r.from===to && r.to===from);
  if (path?.afterPuzzle!==undefined && path.from===from) {
    return settled.has(path.afterPuzzle) ? undefined : plan.preparation?.puzzles[path.afterPuzzle];
  }
  const gate=path?.description.match(/^(?:the )?[\p{L} ’'-]+ (?:connects(?: both ways)?|opens|is passable|is accessible) (?:only )?(?:once|after) puzzle (\d+) (?:is|has been) (?:solved or bypassed|completed|resolved)[.!]?$/iu);
  if (gate && !qualified(gate[0])) {
    const index=Number(gate[1]);
    const puzzle=plan.preparation?.puzzles[index];
    if (puzzle && (puzzle.areaId===from || puzzle.areaId===to) && !settled.has(index)) return puzzle;
  }
  for (const beat of plan.oneOffRoute ?? []) {
    if (beat.kind!=="puzzle" || settled.has(beat.index)) continue;
    const puzzle=plan.preparation?.puzzles[beat.index];
    const effect=puzzle?.mechanics?.proof?.result;
    if (puzzle?.areaId===from && effect && openedDestination(effect)===destination) return puzzle;
  }
}

export function earlierBattles(plan:CampaignPlan) {
  return (plan.oneOffRoute ?? []).flatMap(b=>b.kind==="combat" &&
    b.index!==plan.mainStory.climax?.encounterIndex ? [b.index] : []);
}

// A confrontation over a specific workstation need not follow the party
// down a different road once they have actually used that station.
export function localStation(plan:CampaignPlan,index:number) {
  const encounter=plan.encounters[index];
  const trigger=encounter?.prep?.trigger ?? "";
  const site=trigger.match(/^(?:after|once) puzzle (\d+) is (?:solved|completed) or bypassed, the (?:party|heroes) (?:approaches|approach|reaches|reach) the guarded (\p{L}+)(?: or (?:tries|try) to (?:move|take|use) its \p{L}+)?[.!]$/iu);
  if (!site || !earlierBattles(plan).includes(index) ||
      /\b(?:road|path|way|passage|exit|gate|door|entrance|bridge|stairs|crossing|route)\b/i.test(site[2]) ||
      /\b(?:refuse passage|guarding access|blocks? (?:the )?(?:exit|road|path|way))\b/i.test(encounter.alternatives)) return;
  const order=plan.oneOffRoute!;
  const at=order.findIndex(b=>b.kind==="combat" && b.index===index);
  const next=order[at+1];
  if (next?.kind!=="puzzle" || !order.slice(0,at).some(b=>b.kind==="puzzle" && b.index===Number(site[1]))) return;
  const station=plan.preparation?.puzzles[next.index];
  if (station?.areaId===encounter.areaId && new RegExp(`\\b${site[2]}\\b`,"iu").test(station.title))
    return {station:next.index,prerequisite:Number(site[1])};
}

// Passage is evidence of access only. Neither a detour nor a grant removes
// the defenders, exposes their equipment, or awards combat consequences.
export function encounterPassage(plan:CampaignPlan,memory:NarrativeMemory|undefined,index:number) {
  const site=plan.encounters[index]?.areaId;
  if (!site || !memory?.passages?.length || !earlierBattles(plan).includes(index)) return;
  return memory.passages.find(p=>p.encounter===index && p.to!==site &&
    (p.grant ? p.station===undefined && p.from===site && p.to===encounterExit(plan,index)?.to &&
      p.grant.witnesses.includes(p.grant.playerId) :
      p.to===plan.encounters[plan.mainStory.climax!.encounterIndex]?.areaId &&
      (p.from!==site || p.station!==undefined && localStation(plan,index)?.station===p.station)) &&
    plan.routes.some(r=>r.from===p.from && r.to===p.to || r.to===p.from && r.from===p.to));
}

export function passageGrant(intent:string,quote:string,destination:string,bound=false) {
  if (!bound && /^speak to /i.test(intent.trim())) return;
  const plain=intent.trim().match(/^(?:ask|persuade) (?:the )?(\p{L}+)s (?:for passage|to let (?:the party|us) (?:pass|through))[.!]?$/iu);
  const directed=directedAppeal(intent,destination) ?? openingRequest(intent)?.slice(0,-1) ?? plain?.[1];
  if (directed && /^speak to /i.test(intent.trim())) {
    const opening=quote.match(/^([\p{L} ’'-]+) speaks to the (\p{L}+) about the ([\p{L} -]+) and asks for passage to the (\p{L}+)\. The (\p{L}+) (?:shifts|moves|rolls|pulls) (?:a|the) (?:crate|wagon|cart|barricade|gate|barrier) aside(?:, its [\p{L} -]+)?\. [“"](?:All right\. )?You can go through to the (\p{L}+)\.[”"]$/iu);
    if (opening && opening[2].toLowerCase()===directed && opening[5].toLowerCase()===directed &&
        opening[4].toLowerCase()===opening[6].toLowerCase() &&
        intent.trim().replace(/[.!]$/,"").toLowerCase()===`speak to the ${directed} about the ${opening[3]} and request passage to the ${opening[4]}`.toLowerCase() &&
        !qualified(quote) && !/\b(?:but|until|only|instead|blocked|locked|pretends?|imagines?)\b/i.test(quote)) return directed;
  }
  if (directed && new RegExp(`^[\\p{L} ’'-]+ (?:asks|appeals to) the ${directed}s for passage\\. The ${directed}s agree to let the party through[.!]$`,"iu").test(quote))
    return directed;
  const warning=warningAppeal(intent,destination);
  if (warning && !qualified(quote) && !/[“”"?]|\b(?:but|until|only|except|later|instead|before|after|still|pretends?|imagines?|recalls?|blocked|locked|refuses?|denies)\b/i.test(quote)) {
    const grant=quote.match(/(?:^|[.!] )The (\p{L}+s) (?:agree to let the party through|(?:move|push|roll|shift) the (cart|gate|wagon|barricade) aside(?:, (?:its|the) [\p{L} -]+,)? and let (?:you|the party|us) (?:pass|through))[.!]$/iu);
    if (grant?.[1].toLowerCase()===warning.defenders && (!grant[2] || grant[2].toLowerCase()===warning.barrier))
      return warning.defenders.slice(0,-1);
  }
  const access=intent.trim().match(/^(?:ask|persuade) (?:the )?(\p{L}+) to open (?:the )?(?:road|path|way|gate) so (?:we|the party) can (?:check on|reach|help|investigate) (?:the )?([\p{L} -]+?)(?: after the [\p{L} -]+ warning)?[.!]?$/iu);
  if (access && !qualified(intent) && ` ${destination.toLowerCase()} `.includes(` ${access[2].toLowerCase()} `)) {
    // Attribute the final, unquoted act to the requested defenders. Prior
    // dialogue alone cannot grant access, and a later reversal invalidates it.
    const clearance=quote.match(/(?:^|[.!][”"]? )The (\p{L}+) (?:move|push|roll|shift) the (?:cart|gate|crate|wagon|barricade|barrier) aside(?:, (?:its|the) [\p{L} -]+,)? and let (?:you|the party|us) (?:pass|through)[.!]$/iu);
    if (clearance && clearance[1].toLowerCase()===access[1].toLowerCase() &&
        !/\b(?:unless|if|until|only|except|pretends?|imagines?|recalls?|later|instead|after|before|blocked|locked|refuses?|denies|never|cannot)\b/i.test(quote) &&
        !/[“”"]/.test(quote.replace(/“[^“”]*”|"[^"]*"/g,"")))
      return access[1].replace(/s$/i,"");
  }
  // A successful request followed by the defender physically opening the
  // route is direct evidence. A gap alone, or an offer to open one, isn't.
  const opening=intent.trim().match(/^(?:ask|persuade) (?:the )?(\p{L}+?)s? to open (?:the )?(?:way|path|road|gate|barricade)(?: so (?:the party|we) can (?:investigate|reach|help|aid|rescue) [\p{L} ’'-]+)?[.!]?$/iu);
  if (opening && !qualified(intent.replace(/\bwithout (?=depriving|harming|disturbing|damaging)/iu,"")) &&
      !/\b(?:or|before|after|instead|pretend|imagine|other|another)\b/i.test(intent)) {
    const cleared=quote.match(/^[\p{L}’-]+(?: [\p{L}’-]+)?['’]s request to open the (?:way|path|road|gate|barricade) to (?:the )?([\p{L} -]+?) succeeds: the (\p{L}+?)s? (?:shifts?|push(?:es)?|moves?|rolls?|pulls?) (?:a|the) (?:cart|crate|barrier|barricade|wagon|gate) aside, opening a gap in the (?:barrier|barricade|gate|fence|wall)\.(?: The (\p{L}+) says, [“"]([^“”"]+)[”"])?$/iu);
    if (cleared && cleared[2].toLowerCase()===opening[1].toLowerCase() &&
        ` ${destination.toLowerCase()} `.includes(` ${cleared[1].toLowerCase()} `) &&
        (!cleared[3] || cleared[3].toLowerCase()===opening[1].toLowerCase() &&
          !qualified(cleared[4].replace(/\bI don['’]t want\b/gi,"")) &&
          !/\b(?:you|your|pass|passage|through|enter|gap|gate|barricade|way|path|road|but|until|only|first|wait|stop|except|blocked|closed|locked|deny|refuse|stay|back|forbidden|before|after|later|instead)\b/i.test(cleared[4])))
      return opening[1];
  }
  const appeal=intent.trim().match(/^tell (?:the )?(\p{L}+?)s? about [\p{L} ’'-]+,? and ask for passage to (?:the )?([\p{L} -]+)[.!]?$/iu);
  if (appeal && !` ${destination.toLowerCase()} `.includes(` ${appeal[2].toLowerCase()} `)) return;
  const request=intent.trim().match(/^(?:ask|persuade) (?:the )?(?:armed )?(\p{L}+?)s? (?:for passage|to let (?:the party|us) (?:pass|through))(?: to (?:help|aid|rescue) [\p{L} -]+)?[.!]?$/iu) ??
    intent.trim().match(/^tell (?:the )?(\p{L}+?)s [\p{L} ’'-]+ and (?:urgently )?(?:ask|urge) them to let (?:the party|us) (?:pass|through)(?: immediately)?(?: while they (?:hold|keep) their post| to (?:check on|confirm|help|aid|rescue) [\p{L} -]+)?[.!]?$/iu) ?? appeal;
  if (!request || qualified(intent) || qualified(quote.replace(/\byou may pass\b/gi,"you can pass")) ||
      /\b(?:only|provided|first|instead|refuses?|denies|pretends?|imagines?|jokes?|lies|recalls?|withdraws?)\b/i.test(quote)) return;
  const role=request[1];
  // A guard can direct the party through an existing gap. Bind the
  // gesture and explicit invitation to the same speaker and receipt.
  const direction=quote.match(/(?:^|[.!] )the (\p{L}+) (?:nods and )?(?:motions|gestures|points) (?:toward|to|at) (?:a|the) (?:gap|opening|passage)(?: (?:beside|between|in|by) the [\p{L}-]+)?\. [“"](?:all right\. )?(?:go (?:on )?through|pass through)(?: and help them(?: down| up| out)?)?[.!][”"]$/iu);
  if (direction && direction[1].toLowerCase()===role.toLowerCase() &&
      !/[?]|\b(?:but|until|before|after|unless|or|wait|stop|except|locked|blocked|closed|still|later|instead|pretend|imagine|dream|suppose|remember)\b/i.test(`${intent} ${quote}`) &&
      !/[“”"]/.test(quote.slice(0,direction.index))) return role;
  // A narrator's direct report of permission is as binding as quoted
  // dialogue. Reject reported hopes, conditions and conflicting barriers.
  if (!/[“”"?]|\b(?:or|before|after|until|but|except|blocked|locked|still|later|pretend|imagine|hope|dream|suppose|claim|predict|expect|promise|remember)\w*\b/i.test(quote) &&
      !/\b(?:or|before|after|instead|pretend|imagine)\b/i.test(intent) &&
      new RegExp(`(?:^|[.!] )the (?:${role}s agree|${role} agrees) to let the party (?:pass|through)[.!]$`,"iu").test(quote))
    return role;
  // A spoken invitation alone can mean "continue talking". Require the
  // same defenders to physically clear the barrier in this action's receipt.
  const clearance=new RegExp(`(?:^|[.!] )the ${role}s? (?:shifts?|push(?:es)?|moves?|rolls?|pulls?) the (?:cart|crate|barrier|barricade|wagon|gate) aside(?:, [\\p{L} ’'-]+| with a \\p{L}+)?\\. `,"iu");
  const invitation=/[“"](?:[^“”"!.]+\? )?(?:go (?:on|ahead|through)|pass through)(?:, then)?[.!](?: (?:we|i)(?:['’]ll| will) (?:stay here|hold (?:our|my) post)\.)?[”"](?: The (?:uphill |downhill )?(?:path|road|way|gate) is open\.)?$/iu;
  const reply=quote.match(invitation);
  if (reply && !/\b(?:but|before|after|until|instead|only|wait|stop|except|back|refuse|again|locked|blocked)\b/i.test(quote) &&
      !/\b(?:or|pretend|imagine|unless|instead|after|before)\b/i.test(intent)) {
    const lead=quote.slice(0,reply.index);
    const cleared=lead.match(clearance);
    if (cleared && !/[“”"]/.test(lead) && new RegExp(`^(?:(?:one|a|the) ${role} (?:says|answers|replies)[,:] )?$`,"iu")
      .test(lead.slice(cleared.index!+cleared[0].length))) return role;
  }
  const grant=quote.match(/[“"](?:[^"”?!]*[,.:] (?:but )?)?you (?:can|may) pass(?: to (?:the )?([\p{L} -]+))?\.[”"]$/iu);
  if (!grant || !new RegExp(`\\b(?:one|a|the) ${role} (?:says|answers|replies|lifts|raises|steps|moves|nods)\\b[^.!?"“”]*[.,:]?\\s*$`,"iu").test(quote.slice(0,grant.index))) return;
  if (grant[1] && !` ${destination.toLowerCase()} `.includes(` ${grant[1].toLowerCase()} `)) return;
  return role;
}

export function recordPassage(plan:CampaignPlan,memory:NarrativeMemory,area:string,round:SkillCheckRound,
  witnesses:string[],settled:Set<number>,actors?:string[]) {
  const index=nextBattle(plan,memory,settled);
  if (index===undefined) return;
  const guard=plan.encounters[index];
  if (guard.areaId!==area) return;
  const edge=encounterExit(plan,index);
  const dest=edge && plan.areas.find(a=>a.id===edge.to);
  if (!edge || !dest) return;
  for (const [i,{playerId,text,actionId,operation}] of round.actions.entries()) {
    const action=memory.actions?.find(a=>a.actionId===actionId && a.playerId===playerId && a.intent===text);
    const rolls=round.results.filter(r=>r.playerId===playerId);
    if (!actionId || !action?.evidence || action.status!=="success" || rolls.length!==1 ||
        rolls[0].skill!=="persuasion" || !rolls[0].success || action.check!==rolls[0].summary.slice(0,400) ||
        !witnesses.includes(playerId) || !witnesses.every(id=>action.witnesses?.includes(id)) ||
        action.location!==plan.areas.find(a=>a.id===area)?.name) continue;
    // A compiled success has an exact action, roll and edge. Do not infer
    // the authorized effect a second time from creative dialogue.
    const terms=passageTerms(plan,index);
    if (operation?.kind==="passage" || terms && preparedRequest(plan,terms,text)) {
      if (!actors) continue;
      if (passageReceipt(plan,area,memory,settled,round,i,actors[i],witnesses)!==action.evidence) {
        // A joint concession must match every recorded speaker and roll.
        const batch=preparedPassageGrant(plan,area,memory,settled,round,actors,witnesses);
        const grant=batch?.outcomes.find(o=>o.status==="success");
        if(!batch || !grant || grant.action!==i || grant.quote!==action.evidence ||
            !batch.outcomes.every(o=>memory.actions?.some(r=>r.actionId===round.actions[o.action].actionId &&
              r.playerId===round.actions[o.action].playerId && r.status===o.status && r.evidence===o.quote &&
              r.check===round.results.find(d=>d.playerId===r.playerId)?.summary.slice(0,400) &&
              witnesses.every(id=>r.witnesses?.includes(id))))) continue;
      }
      (memory.passages??=[]).push({...edge,grant:{actionId,playerId,quote:action.evidence,witnesses:[...witnesses]}});
      return;
    }
    const role=passageGrant(text,action.evidence,dest.name,rolls[0].challengeId===passageId(index,actionId));
    if (rolls[0].challengeId?.startsWith("passage:") &&
        (rolls[0].challengeId!==passageId(index,actionId) || passageTerms(plan,index)?.defenders!==`${role?.toLowerCase()}s`)) continue;
    if (guard.prep?.passage) {
      if (!role || rolls[0].challengeId!==passageId(index,actionId) ||
          travelObstacle(plan,area,edge.to,memory,settled)?.encounter!==index) continue;
    } else if (!role || !guard.alternatives.split(/[.!?;,]/).some(line=>!qualified(line) &&
        new RegExp(`^(?:persuade|ask) (?:the )?${role}s? to (?:open (?:the )?(?:barricade|gate|door|path|way|road)|allow passage|let (?:you|the party) (?:pass|through)|grant passage)\\b`,"iu").test(line.trim()))) continue;
    (memory.passages??=[]).push({...edge,grant:{actionId,playerId,quote:action.evidence,witnesses:[...witnesses]}});
    return;
  }
}

export function recordDetour(plan:CampaignPlan,memory:NarrativeMemory,from:string,to:string,settled:Set<number>) {
  const climax=plan.mainStory.climax;
  if (!climax || plan.encounters[climax.encounterIndex]?.areaId!==to ||
      !plan.routes.some(r=>r.from===from && r.to===to || r.to===from && r.from===to) ||
      travelObstacle(plan,from,to,memory,settled)) return;
  const index=battleHandoff(plan,memory,settled)?.index;
  if (index===undefined || to===plan.encounters[index].areaId) return;
  if (from===plan.encounters[index].areaId) {
    const local=localStation(plan,index);
    if (!local || !settled.has(local.prerequisite) || !settled.has(local.station)) return;
    (memory.passages??=[]).push({encounter:index,from,to,station:local.station});
    return;
  }
  (memory.passages??=[]).push({encounter:index,from,to});
}

// A guarded path can be identified without guessing which way the party
// meant to go only when it leads to one adjacent downstream route location.
function exitGuard(plan:CampaignPlan,from:string,to:string,memory?:NarrativeMemory,settled?:Set<number>) {
  const route=plan.oneOffRoute ?? [];
  for (const beat of route) {
    if (beat.kind!=="combat" || memory?.defeatedEncounters?.includes(beat.index)) continue;
    const access=encounterPassage(plan,memory,beat.index);
    if (access?.grant && access.from===from && access.to===to) continue;
    const encounter=plan.encounters[beat.index];
    if (encounter?.areaId!==from) continue;
    // A summoned patrol can intercept departure even when the aftermath
    // describes a lane rather than a door. Preserve the way back.
    const station=summonedAfter(plan,beat.index);
    if (encounter.prep?.passage) {
      if (passageTerms(plan,beat.index)?.to===to && (station===undefined || settled?.has(station) ||
          memory?.mechanisms?.some(m=>m.index===station && m.outcome))) return beat.index;
      continue;
    }
    if (station!==undefined) {
      if (!(settled?.has(station) ?? memory?.mechanisms?.some(m=>m.index===station && m.outcome))) continue;
      const departure=encounter.prep?.trigger.match(/[.;]\s*(?:it|they|the [\p{L} -]+) attacks? when the (?:party leaves|heroes leave)(?: (?:the )?([\p{L} -]+?))?(?: or threatens? (?:its|their) position)?[.!]?$/iu);
      const site=plan.areas.find(a=>a.id===from)?.name.replace(/^the /i,"").toLowerCase();
      if (departure && (!departure[1] || departure[1].toLowerCase()===site) &&
          encounterExit(plan,beat.index)?.to===to) return beat.index;
    }
    const passage=encounter?.prep?.aftermath.split(/(?<=[.!?])\s+/)[0] ?? "";
    if (qualified(passage)) continue;
    const opening=passage.match(/^(?:the )?(?:path|way|passage|road|gate|door) (?:is (?:now )?(?:open|clear)|opens)(?: (?:to|into|toward) (?:the )?([^.!?]+))?[.!]?$/i);
    const refusal=/\b(?:refuse|deny) passage\b/i.test(encounter.prep?.trigger ?? "") &&
      /\b(?:guarding access|guarding the (?:way|passage|gate|door|path))\b/i.test(encounter.alternatives);
    if (!opening && !refusal || opening?.[1] && opening[1].toLowerCase()!==plan.areas.find(a=>a.id===to)?.name.toLowerCase().replace(/^the /,"")) continue;
    if (encounterExit(plan,beat.index)?.to===to) return beat.index;
  }
}

export function guardedExit(plan:CampaignPlan,from:string,to:string,memory?:NarrativeMemory) {
  return exitGuard(plan,from,to,memory)!==undefined;
}

export function travelObstacle(plan:CampaignPlan,from:string,to:string,memory:NarrativeMemory|undefined,settled:Set<number>) {
  const puzzle=passageGate(plan,from,to,settled);
  if (puzzle) return {kind:"puzzle" as const,puzzle};
  const encounter=exitGuard(plan,from,to,memory,settled);
  if (encounter!==undefined) return {kind:"guard" as const,encounter};
}

export function guardedApproach(plan:CampaignPlan,area:string,memory:NarrativeMemory|undefined,settled:Set<number>) {
  const pending=nextBattle(plan,memory,settled);
  if (pending===undefined || plan.encounters[pending]?.areaId!==area) return;
  const edge=encounterExit(plan,pending);
  if (edge && travelObstacle(plan,area,edge.to,memory,settled)?.encounter===pending) return plan.encounters[pending];
}

export function preparedPassageGrant(plan:CampaignPlan,area:string,memory:NarrativeMemory|undefined,settled:Set<number>,
  round:SkillCheckRound,actors:string[],witnesses:string[]) {
  const index=nextBattle(plan,memory,settled);
  if (index===undefined) return;
  const terms=passageTerms(plan,index);
  if (!terms || terms.from!==area || travelObstacle(plan,area,terms.to,memory,settled)?.encounter!==index) return;
  return passageDecision(terms,round,actors,witnesses,plan.areas.find(a=>a.id===terms.to)?.name,plan);
}

// Other seats may be doing unrelated things. Only this speaker's result
// can establish their concession, even in a mixed round.
export function passageReceipt(plan:CampaignPlan,area:string,memory:NarrativeMemory|undefined,settled:Set<number>,
  round:SkillCheckRound,index:number,actor:string,witnesses:string[]) {
  const action=round.actions[index],op=action?.operation;
  if (!action || round.followers?.length) return;
  const pending=nextBattle(plan,memory,settled);
  if(pending===undefined) return;
  const terms=passageTerms(plan,pending);
  if(!terms || terms.from!==area) return;
  if(op) {
    if(op.kind!=="passage" || action.suggestionIndex===undefined || op.from!==area || op.encounter!==pending ||
        action.plannedCheck?.skill!=="persuasion" || terms.to!==op.to || terms.defenders!==op.defenders) return;
  } else if(!preparedRequest(plan,terms,action.text)) return;
  const results=round.results.filter(r=>r.playerId===action.playerId);
  if (results.length!==1 || !results[0].success) return;
  return preparedPassageGrant(plan,area,memory,settled,{party:true,actions:[action],results},[actor],witnesses)?.outcomes[0].quote;
}

// A summoned group does not exist on site until its trigger fires. Bind
// ordinals to the authored route, not the remaining puzzle list.
export function summonedAfter(plan:CampaignPlan,index:number) {
  const encounter=plan.encounters[index];
  const trigger=encounter?.prep?.trigger ?? "";
  const match=trigger.match(/^(?:solving or bypassing|completing or bypassing) the (first|second|third|fourth) (?:station|puzzle|device) (?:draws|summons|attracts|calls forth) (?:the |a |an )?[\p{L} -]+[.;]/iu);
  if (!match || /\b(?:unless|alternatively|otherwise|also|instead)\b/i.test(trigger)) return;
  const order=plan.oneOffRoute ?? [];
  const position=order.findIndex(b=>b.kind==="combat" && b.index===index);
  const prior=order.slice(0,position).filter(b=>b.kind==="puzzle");
  const station=prior[["first","second","third","fourth"].indexOf(match[1].toLowerCase())]?.index;
  if (position>0 && station!==undefined && plan.preparation?.puzzles[station]?.areaId===encounter.areaId) return station;
}

// Route order recommends a lead. Only a physical access rule or the
// encounter's explicit trigger makes a station mandatory.
export function battleHandoff(plan:CampaignPlan,memory:NarrativeMemory|undefined,settled:Set<number>,areaId?:string) {
  let station:number|undefined;
  for (const beat of plan.oneOffRoute ?? []) {
    if (beat.kind==="combat" && !memory?.defeatedEncounters?.includes(beat.index) && !encounterPassage(plan,memory,beat.index)) {
      if (beat.index===plan.mainStory.climax?.encounterIndex) return;
      const encounter=plan.encounters[beat.index];
      const summons=summonedAfter(plan,beat.index);
      if (summons!==undefined && !settled.has(summons)) {
        if (areaId && areaId!==encounter.areaId && areaId===plan.encounters[plan.mainStory.climax!.encounterIndex]?.areaId) continue;
        return {index:beat.index,waiting:plan.preparation!.puzzles[summons]};
      }
      const trigger=encounter.prep?.trigger.match(/^(?:after|once) puzzle (\d+) (?:is |has been )?(?:solved|completed|resolved)\b/i);
      const prior=station!==undefined && plan.preparation?.puzzles[station];
      const waiting=trigger ? !settled.has(Number(trigger[1])) ? plan.preparation?.puzzles[Number(trigger[1])] : undefined :
        prior && prior.areaId!==encounter.areaId ? passageGate(plan,prior.areaId,encounter.areaId,settled) : undefined;
      return {index:beat.index,waiting};
    }
    station=beat.kind==="puzzle" ? beat.index : undefined;
  }
}

export function nextBattle(plan:CampaignPlan,memory:NarrativeMemory|undefined,settled:Set<number>) {
  const battle=battleHandoff(plan,memory,settled);
  return battle?.waiting ? undefined : battle?.index;
}

// A station may be visible and safe to preview before its input exists.
// Require explicit creation and transformation of the same local object.
export function missingStationInput(plan:CampaignPlan,index:number,settled:Set<number>) {
  return stationDependency(plan,index,settled)?.input;
}

// The peaceful alternative expires on victory. Do not infer that the
// defenders died, that a second obstacle opened or that anyone travelled.
export function clearedGuard(plan:CampaignPlan,area:string,memory:NarrativeMemory|undefined,settled:Set<number>) {
  const cleared=memory?.defeatedEncounters?.flatMap(index=>{
    const terms=passageTerms(plan,index);
    if(!terms || terms.from!==area || travelObstacle(plan,area,terms.to,memory,settled)) return [];
    const destination=plan.areas.find(a=>a.id===terms.to);
    return destination ? [{...terms,notice:`The ${terms.defenders} have fallen. The way to ${destination.name} is clear.`}] : [];
  });
  if(cleared?.length===1) return cleared[0];
}

// Guard aftermath notes can describe negotiation first. Only a verified
// open exit establishes passage after combat, regardless of sentence order.
export function earlierVictoryNotice(plan:CampaignPlan,index:number,memory:NarrativeMemory,settled:Set<number>) {
  const encounter=plan.encounters[index];
  if (!encounter || !memory.defeatedEncounters?.includes(index)) return;
  const fallback="The immediate threat is gone.";
  if (encounter.prep?.passage || passageTerms(plan,index)) {
    const cleared=clearedGuard(plan,encounter.areaId,memory,settled);
    return cleared?.encounter===index ? cleared.notice : fallback;
  }
  const effect=encounter.prep?.aftermath.split(/(?<=[.!?])\s+/)[0];
  return effect && !/\b(if|unless|later|would|could|when|will|concession|agreement|negotiation|permission)\b/i.test(effect) ? effect : fallback;
}

export function stationDependency(plan:CampaignPlan,index:number,settled:Set<number>) {
  if (plan.length!=="one-off" || settled.has(index)) return;
  const target=plan.preparation?.puzzles[index];
  const required=target?.mechanics?.inputFrom;
  if(required) return settled.has(required.puzzle) ? undefined : {source:required.puzzle,input:required.item};
  const result=target?.mechanics?.proof?.result ?? "";
  const input=result.match(/^The ([\p{L}-]+) (?:becomes|is converted into|is transformed into) (?:a|an|the) /iu)?.[1];
  if (!target || !input || qualified(result) || !new RegExp(`^To (?:prepare|convert|process|transform|transfer|finish|seal) the ${input}\\b`,"iu")
    .test(target.mechanics?.orientation ?? "")) return;
  const creates=new RegExp(`^(?:a|an|the) (?:[\\p{L}-]+ ){0,2}${input} (?:forms|is created|is produced|is formed)\\b`,"iu");
  const route=plan.oneOffRoute ?? [];
  const at=route.findIndex(b=>b.kind==="puzzle" && b.index===index);
  if (at<1) return;
  const sources=route.slice(0,at).filter(b=>{
    const p=b.kind==="puzzle" && plan.preparation?.puzzles[b.index];
    const effect=p && p.mechanics?.proof?.result;
    return p && p.areaId===target.areaId && effect && !qualified(effect) && creates.test(effect) &&
      (p.mechanics?.moves ?? []).filter(m=>m.effect==="bypass").every(m=>!qualified(m.response) && creates.test(m.response));
  });
  if (sources.length===1 && !settled.has(sources[0].index))
    return {input:input.toLowerCase(),source:sources[0].index};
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
          /\b(?:(?:expos(?:es|ing)|reveal(?:s|ing))\b[^.!?]{0,80}\b(?:station|mechanism|device|puzzle|controls|selector|panel|board|keys|sockets)|(?:opens?|clears?) (?:the )?(?:way|access)|stations? (?:is|are) (?:now )?accessible)\b/i.test(aftermath))
        barriers.add(encounter.areaId);
    } else if (beat.kind==="puzzle" && !settled.has(beat.index)) {
      const puzzle=plan.preparation?.puzzles[beat.index];
      if (!puzzle) continue;
      const gate=puzzle.mechanics?.accessibleAfter;
      if(gate ? gate.kind==="combat" ? !memory?.defeatedEncounters?.includes(gate.index) : !settled.has(gate.index)
          : barriers.has(puzzle.areaId)) blocked.add(beat.index);
      const result=puzzle.mechanics?.proof?.result ?? "";
      if (!qualified(result) && /\b(?:(?:expos(?:es|ing)|reveal(?:s|ing)|opens? (?:the )?way to) (?:the )?(?:next|last|final) (?:station|mechanism|device|puzzle)|(?:next|last|second|final) station (?:can operate|becomes usable))\b/i.test(result))
        barriers.add(puzzle.areaId);
    }
  }
  return blocked;
}

export function unavailableStations(plan:CampaignPlan|null|undefined,memory:NarrativeMemory|undefined,settled:Set<number>) {
  return plan ? new Set([...settled,...blockedStations(plan,memory,settled)]) : settled;
}
