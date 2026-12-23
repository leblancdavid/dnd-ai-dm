import {
  ExplorationSpellCastSchema, type CampaignDifficulty, type CampaignPlan, type CampaignPlayView, type Character,
  type NarrativeMemory, type PartyScenes, type RequestDecisionInput, type SkillCheckRound,
} from "@dnd/shared";
import { atWillInvocationSpells, bookRituals, characterSpells, hasEyesOfTheRuneKeeper } from "@dnd/rules-engine";
import { z } from "zod";
import { openingContacts, priorReadings, recallScene, viewpoint } from "./story-memory";
import type { StoryUpdate } from "./story-memory";
import { availableRoutes, liveRouteImage, openAction, pendingRelease, superseded, unverifiedEnding } from "./story-state";
import { finaleHere, progressionQuestion, settledPuzzles, storyProgression, waitingFor } from "./story-progression";
import { climaxArea, direct, directorBrief, localContacts, publicAnswers, puzzleLead, puzzleReturn, readingFollowUps, recalledAnswers, witnessedTerms } from "./story-director";
import { command, directRequest, inspectionKey, interpret, objectiveCommand } from "./story-intent";
import { challengeArea } from "./story-benefits";
import { guardedMenu, passageOption } from "./story-options";
import { puzzleActionEvidence, readingInspection, solvedMoves, writtenClue } from "./story-puzzles";
import { puzzleContext } from "./prepared-adventure";
import { characterNarrationName } from "./story-narration";
import { unansweredQuote } from "./story-round";
import { openingQuestionsOnly } from "./moving-items";
import { blockedStations, clearedGuard, encounterPassage, guardedApproach, nextBattle, openedDestination, travelObstacle } from "./story-route";
import { arrivalDescription, battleWarning, rosterView } from "./story-roster";
import { clauses, interactions, transfer } from "./story-operations";
import { audiencePace, oneOffDirection } from "./one-off";

type Progress = CampaignPlayView["progress"];

export function confrontationGuidance(difficulty:CampaignDifficulty="standard") {
  const guidance={
    story:"Make the danger explicit and point out a safe preparation the heroes can see, if one exists.",
    standard:"Show what the visible opposition threatens to do. Give the party a chance to use a clue, negotiate or prepare. Let them decide how to use what they learned.",
    challenging:"Show the warning signs and the stakes. Leave the tactical inference to the party.",
  };
  return `${guidance[difficulty]} Respect local safeguards. Never infer a hazard from scenery or elevation alone. If no terrain danger is established, use the opposition's actions alone. Honor earned advantages. When startingCover.party is false, nobody has earned a sheltered start. When true, the whole group shares that protection in its starting area. An unused supply stays where it was unless someone took it. Match the exact mix of opponents in the selected roster using story names; omit counts by role if uncertain. Never add obstacles to prolong a fight, hide an irreversible cost or choose for the heroes.`;
}

/** Both public travel paths use the same read-aloud material. Never turn an
 * arrival into a discovery, a solved mechanism or a decision on a hero's behalf. */
export function arrivalBrief(plan:CampaignPlan, memory:NarrativeMemory, areaId:string, witnesses:string[],
  first:boolean, settled:Set<number>, history:Parameters<typeof puzzleReturn>[4]) {
  const area = plan.areas.find(a => a.id === areaId);
  if (!area || !witnesses.length) return;
  const view = {areaId,location:area.name,witnesses};
  if (plan.length === "one-off") direct(memory,view,{},first);
  if (!first) {
    const recap = puzzleReturn(plan,memory,view,settled,history);
    if (recap || plan.length !== "one-off" || memory.scenes.some(s => s.location === area.name && s.danger)) return recap;
    // Reaching a previously suggested witness is a chance to ask, not
    // permission to answer. Only suggest a lead for a shared investigation.
    const leads = plan.preparation?.puzzles.flatMap((p,index) => {
      if (settled.has(index) || p.areaId === areaId ||
          !memory.puzzles.some(r => r.index === index && r.witnesses.length)) return [];
      const site = plan.areas.find(a => a.id === p.areaId);
      if (!site) return [];
      const lead = puzzleLead(plan,index,memory,{areaId:site.id,location:site.name,witnesses});
      if (lead?.arrival?.areaId !== areaId) return [];
      const reminder = lead.arrival.reminder;
      return reminder.length <= 300 && !unverifiedEnding(reminder) ? [reminder] : [];
    });
    if (leads?.length === 1) return {reminder:leads[0],question:"Do you ask now or pursue another lead?"};
    return;
  }
  if (plan.length !== "one-off" || memory.scenes.some(s => s.location === area.name && s.danger)) return;
  if(plan.preparation?.puzzles.length===0 && !memory.finale) {
    const step=storyProgression(plan,memory,settled,areaId);
    const warning=step.phase==="final-battle" && step.areaId===areaId &&
      battleWarning(plan,areaId,undefined,witnesses.length);
    if(warning) return {reminder:warning.warning,question:warning.question,confrontation:warning.suggestions};
  }
  const blocked=blockedStations(plan,memory,settled);
  const puzzles = plan.preparation?.puzzles.filter((p,i) => p.areaId === areaId && !settled.has(i) && !blocked.has(i) &&
    !memory.mechanisms?.some(m => m.index === i));
  const orientation = puzzles?.length === 1 && puzzles[0].mechanics?.orientation;
  if (orientation && !unverifiedEnding(orientation) && !superseded(memory,orientation)) {
    const puzzle=puzzles[0];
    if(puzzle.context && area.observations?.some(o=>o.onArrival && o.kind==="inspect" && o.finding===puzzle.context))
      return {reminder:"",question:`What draws your attention at ${area.name}?`};
    const sources=puzzle.writtenSources;
    if (sources?.length===2 && !superseded(memory,puzzle.setup) &&
        sources.every(s=>/^[\p{L} ]{2,40}$/u.test(s) && !memory.world?.some(f=>
          ` ${command(f.subject)} `.includes(` ${command(s)} `))) &&
        writtenClue(puzzle,`Read the ${sources.join(" and the ")}`,"Listener")?.second) {
      const labels=`the ${sources.join(" and the ")}`;
      const context=puzzleContext(plan,plan.preparation!.puzzles.indexOf(puzzle));
      if(context && plan.prepared && area.description.includes(context) && !superseded(memory,context) &&
          plan.mainStory.climax?.requiredBattle?.afterPuzzle===plan.preparation!.puzzles.indexOf(puzzle) && readingInspection(puzzle))
        return {reminder:"",question:"How will you open the screen to reach the levers?",publicSources:{areaId,labels:[...sources],screen:true}};
      if(context && readingInspection(puzzle) && !superseded(memory,context))
        return {reminder:area.description.includes(context) ? `You can read ${labels} here.` : context,
          question:"What do you want to examine first?",publicSources:{areaId,labels:[...sources]}};
      // The controls already explain safe tests. Point to the local sources
      // once, without promising that every device can be tested safely.
      const named=sources.every(s=>` ${command(orientation)} `.includes(` ${command(s)} `));
      const question=named ? `What do you check first at ${area.name}?` :
        `Will you compare ${labels} or try another approach?`;
      return {reminder:orientation,question,
        publicSources:{areaId,labels:[...sources]}};
    }
    return {reminder:orientation,question:"What do you want to examine or try first?"};
  }
}

export function adjacentExits(plan: CampaignPlan, id: string) {
  return plan.routes.filter(r => r.from === id || r.to === id).map(r => ({
    name: plan.areas.find(a => a.id === (r.from === id ? r.to : r.from))!.name,
    description: r.description,
  }));
}

/** A revealed route is an option. Only point to an adjacent, accessible
 * destination the result actually names; never derive one from route order. */
export function revealedExit(plan:CampaignPlan,area:string,index:number,result:string,
  settled:Set<number>,memory?:NarrativeMemory) {
  if (plan.length!=="one-off" || plan.preparation?.puzzles[index]?.areaId!==area ||
      superseded(memory,result) || /\b(?:not|no|never|unless|if|might|could|blocked|guarded|closed|locked|unsafe)\b/i.test(result)) return;
  const directions=[...result.matchAll(/\b(?:path|way|passage|route|road|track|bridge|stairs|trail|lane|walkway) (?:to|toward|into) (?:the )?([\p{L} ’'-]+?)(?=[.,;!]|$)/giu)];
  const mechanics=plan.preparation.puzzles[index].mechanics;
  const proof=mechanics?.proof?.result;
  // Prepared backups can name the broken spare before the opening.
  // Strip only that exact price, never a warning or a second destination.
  const destination=proof && openedDestination(proof);
  const prefix=mechanics?.brokenSpare && `The ${mechanics.brokenSpare} breaks and `;
  const opening=prefix && result.startsWith(prefix) ? result.slice(prefix.length) : result.split(/,? and /i)[0];
  const opened=destination && (result===proof || result===mechanics?.bypassCost &&
    openedDestination(opening)===destination) ? destination : undefined;
  if (opened ? directions.length>1 || directions.length===1 && command(directions[0][1])!==command(opened)
      : directions.length!==1) return;
  const name=command(opened ?? directions[0][1]);
  const matches=plan.areas.filter(a=>opened ? a.name.toLowerCase().replace(/^the /,"")===opened :
    command(a.name)===name || command(a.name).endsWith(` ${name}`));
  if (matches.length!==1) return;
  const exit=matches[0];
  if (exit.id===area || exit.name.length>120 || !plan.routes.some(r=>r.from===area && r.to===exit.id || r.to===area && r.from===exit.id) ||
      travelObstacle(plan,area,exit.id,memory,new Set([...settled,index]))) return;
  return exit;
}

const landmark=/^(?:stair|stairs|gate|door|doorway|bridge|passage|entrance|controls|crossing|archway|path|threshold)$/;
const approachThreshold=6;

// Conversations can advance the story without settling access. Derive this
// signal from distinct shared receipts at the active site, across visits.
// A destination must be both authored and repeatedly heard. Never copy the
// trigger, opposition or a private instruction into the public question.
export function routeFocus(plan:CampaignPlan,memory:NarrativeMemory|undefined,
  view:ReturnType<typeof viewpoint>,step:ReturnType<typeof storyProgression>) {
  if (step.phase!=="route-battle" || step.areaId!==view.areaId || !view.witnesses.length ||
      !memory?.actions || memory.finale || !plan.areas.some(a=>a.id===step.areaId && a.name===view.location) ||
      plan.areas.filter(a=>a.name===view.location).length!==1) return;
  const encounter=plan.encounters[step.encounter];
  const trigger=command(encounter.prep?.trigger ?? "");
  const setup=command(encounter.setup);
  const mentions=(text:string,place:string)=>` ${text} `.includes(` ${place} `);
  const places=new Set<string>();
  for (const match of encounter.objective.matchAll(/\bthe ((?:[\p{L}-]+ ){0,2}(?:house|gate|door|bridge|crossing|stair|stairs|passage|entrance|controls|barricade|tower|hall|yard|path|platform))\b/giu)) {
    const place=command(match[1]);
    if (mentions(trigger,place) && mentions(setup,place)) places.add(place);
  }
  const heard=new Set<string>();
  for (const a of memory.actions) {
    if (a.location!==view.location || !a.evidence || !["resolved","success","denied","blocked"].includes(a.status) ||
        !view.witnesses.every(id=>a.witnesses?.includes(id)) || superseded(memory,a.evidence)) continue;
    heard.add(command(a.evidence));
  }
  const [place]=places;
  const witnessed=places.size===1 && [...heard].filter(line=>mentions(line,place)).length>=2;
  return {observations:heard.size,place:witnessed ? place : undefined,seen:(quote:string)=>heard.has(command(quote))};
}

// Offer a way to act on a shared observation. The encounter selects the
// relevant place, but cannot introduce a person, grant access or start combat.
export function stalledDecision(plan:CampaignPlan,memory:NarrativeMemory|undefined,view:ReturnType<typeof viewpoint>,
  settled:Set<number>,story:StoryUpdate,prompt?:RequestDecisionInput) {
  const {areaId,witnesses}=view;
  const outcome=story.outcomes?.[0];
  if (!memory || !areaId || !witnesses.length || memory.finale || plan.length!=="one-off" ||
      !outcome || story.outcomes?.length!==1 || !["resolved","blocked","denied"].includes(outcome.status) ||
      Object.entries(story).some(([key,value])=>key!=="outcomes" && value!==undefined)) return;
  // Offer once per quiet stretch. New evidence resets the existing counter;
  // a declined invitation must not become the next loop.
  const {quietTurns,trail}=audiencePace(memory,witnesses);
  if (trail[0]!==areaId) return;
  const step=storyProgression(plan,memory,settled,areaId);
  if (step.phase!=="route-battle") return;
  const focus=routeFocus(plan,memory,view,step);
  const place=focus?.place;
  if (focus?.observations===approachThreshold && place && outcome.status==="resolved" && !focus.seen(outcome.quote) &&
      prompt && prompt.suggestions.length<4 && ![prompt.question,...prompt.suggestions].some(s=>command(s).includes(place))) {
    const question=`${prompt.question} You could also approach the ${place}.`;
    const option=`Approach the ${place}`;
    if (question.length<=500 && option.length<=160)
      return {question,suggestions:[...prompt.suggestions,option],suggestionChecks:[...prompt.suggestions.map(()=>null),null]};
  }
  if (quietTurns!==3) return;
  const site=plan.areas.find(a=>a.id===step.areaId);
  if (!site || plan.areas.filter(a=>a.name===site.name).length!==1) return;
  const recent=memory.actions?.filter(a=>a.location===site.name && a.evidence &&
    witnesses.every(id=>a.witnesses?.includes(id)) && !openAction(a) && !superseded(memory,a.evidence)).slice(0,5) ?? [];
  if (site.id!==areaId) {
    if (!recent.some(a=>a.status==="blocked" || a.status==="denied") ||
        !plan.routes.some(r=>r.from===areaId && r.to===site.id || r.to===areaId && r.from===site.id) ||
        travelObstacle(plan,areaId,site.id,memory,settled) || site.name.length>120) return;
    return {question:`Do you return to ${site.name} to try another approach, or stay here?`,
      suggestions:[`Travel to ${site.name}`],suggestionChecks:[null]};
  }
  const encounter=plan.encounters[step.encounter];
  const sites=command(encounter.setup).split(" ").filter(word=>landmark.test(word));
  const lines=recent.map(a=>a.evidence!);
  const target=sites.find(site=>lines.filter(line=>command(line).split(" ").includes(site)).length>=2);
  if (!target || !lines.some(line=>/\b(?:armed|on guard|blocks?|warn(?:s|ing)?)\b/i.test(line))) return;
  return {question:`How do you approach the ${target}? You could move closer, look for cover or step back.`,
    suggestions:[`Approach the ${target}`,"Look for cover","Step back"],suggestionChecks:[null,null,null]};
}

// Some encounters guard access within a room rather than a map exit.
// Only use a visible, contested landmark from the active encounter.
function localStandoff(plan:CampaignPlan,memory:NarrativeMemory|undefined,view:ReturnType<typeof viewpoint>,
  settled:Set<number>,quote:string) {
  const index=nextBattle(plan,memory,settled);
  const encounter=index!==undefined && plan.encounters[index];
  if (!encounter || encounter.areaId!==view.areaId || plan.length!=="one-off" ||
      plan.areas.filter(a=>a.name===view.location).length!==1 ||
      !/\b(?:pass|cross|enter|approach|reach|through|past)\b/i.test(encounter.prep?.trigger ?? "") ||
      /\b(?:if|unless|lets? you|you (?:may|can) pass|steps? aside|stands? down|unguarded|no longer)\b/i.test(quote)) return;
  const sites=command(`${encounter.setup} ${encounter.prep?.trigger}`).split(" ").filter(word=>landmark.test(word));
  // Defenders can permit a conversation at a boundary without yielding
  // the controls beyond it. Require the encounter to guard station access.
  if (/\b(?:stations|controls) (?:are|become) accessible\b/i.test(encounter.prep?.aftermath ?? ""))
    sites.push("controls");
  return sites.find(site=>{
    const barrier=new RegExp(`\\b(?:keep clear of|stay (?:away from|clear of|below)|guarded|blocks?|bars?|guards?|you (?:do not|don['’]t) (?:come|go) (?:up )?to|(?:won['’]t|will not) (?:let you (?:inspect|reach|use|approach)|give up)) (?:the |those )?${site}\\b`,"i");
    const denied=(line:string)=>barrier.test(line) &&
      !/\b(?:no longer|unguarded|you (?:may|can) (?:reach|use|inspect|approach)|steps? aside|stands? down|grants? access|pretends?|imagines?)\b/i.test(line);
    return denied(quote) && memory?.actions?.some(a=>a.location===view.location && a.evidence &&
      ["resolved","success","denied","blocked"].includes(a.status) && view.witnesses.every(id=>a.witnesses?.includes(id)) &&
      !superseded(memory,a.evidence) && denied(a.evidence));
  });
}

/** A conversation at the final obstacle can clarify the stakes without
 * unlocking it. Point back to a witnessed prerequisite or a firm refusal;
 * never choose a route, settle the puzzle or start the confrontation. */
export function obstacleDecision(plan:CampaignPlan, memory:NarrativeMemory|undefined,
  view:ReturnType<typeof viewpoint>, settled:Set<number>, intent:string, outcome:NonNullable<StoryUpdate["outcomes"]>[number]) {
  const climax = plan.mainStory.climax;
  const battle = climax?.requiredBattle;
  if (!view.areaId || !view.witnesses.length ||
      memory?.finale || !["resolved","denied","blocked","success"].includes(outcome.status) ||
      !/^(ask|discuss|negotiate|offer|propose|prepare|persuade|talk|tell|speak|inspect|examine)$/.test(interpret(intent).verb)) return;
  const site=localStandoff(plan,memory,view,settled,outcome.quote);
  if (site) return {question:`Access is still contested at the ${site}. Do you confront the opposition, prepare here or step back?`,
    suggestions:["Confront the opposition","Look for cover","Step back"],suggestionChecks:[null,null,null]};
  if (guardedApproach(plan,view.areaId,memory,settled)) {
    // Two public exchanges can establish a useful moment to offer the
    // actual appeal. Neither exchange is itself a roll or a concession.
    const scene={plan,here:view.areaId,memory,settled};
    const option=passageOption(scene);
    if (option?.prepared && outcome.status==="resolved") {
      const defenders=command(option.terms.defenders);
      const addressed=(request:string,reply:string)=>["ask","tell"].some(verb=>
        command(request).startsWith(`${verb} ${defenders} `)) &&
        ` ${command(reply)} `.includes(` ${defenders} `);
      if (addressed(intent,outcome.quote) && memory?.actions?.some(a=>
          a.location===view.location && a.status==="resolved" && a.evidence &&
          view.witnesses.every(id=>a.witnesses?.includes(id)) &&
          addressed(a.intent,a.evidence) && !superseded(memory,a.evidence))) {
        return guardedMenu(scene);
      }
    }
    const refusal=/\b(?:won['’]t|can['’]t|will not|cannot|refuses? to) (?:let (?:you|the party) (?:through|pass|by)|allow passage|stand aside)\b/i;
    if (!refusal.test(outcome.quote) || !/\b(?:guard|watcher|sentry|soldier|patrol|keeper)s?\b/i.test(outcome.quote)) return;
    return {question:"The way ahead is still guarded. Do you confront the opposition, prepare here or step back?",
      suggestions:["Confront the opposition","Look for cover","Step back"],suggestionChecks:[null,null,null]};
  }
  if (!battle || view.areaId!==climaxArea(plan)) return;
  const visible = (entry:{witnesses?:string[]}) => view.witnesses.every(id => entry.witnesses?.includes(id));
  const prior = memory?.actions?.filter(a => a.location === view.location && visible(a) &&
    a.evidence && !openAction(a) && !superseded(memory,a.evidence)) ?? [];
  const obligation = /\brepair obligation\b/i.test(climax.decision ?? "") &&
    /\b(?:fund|funding|repair|repairs|pledge|money)\b/i.test(intent);
  const step=storyProgression(plan,memory,settled,view.areaId);
  const pending=waitingFor(plan,step);
  if (pending) {
    const place = plan.areas.find(a => a.id === pending.areaId);
    if (!place || !adjacentExits(plan,view.areaId).some(e => e.name === place.name) ||
        !memory?.scenes.some(s => s.location === place.name && visible(s)) ||
        !memory.puzzles.some(p => p.index === plan.preparation!.puzzles.indexOf(pending) && p.witnesses.length)) return;
    const travel = `Return to ${place.name}`;
    if (travel.length > 160) return;
    const reminder = obligation && /\b(?:repair|repairs|pledge|money|fund)\b/i.test(outcome.quote)
      ? "The repairs can be organized afterward. " : "";
    const question = `${reminder}The controls at ${place.name} are still unsettled. Do you return to compare the clues or keep preparing here?`;
    if (question.length > 500) return;
    return {question,suggestions:[travel,"Keep preparing here"],suggestionChecks:[null,null]};
  }
  if (!finaleHere(step,view.areaId)) return;
  const statements = [outcome.quote,...prior.slice(0,4).map(a => a.evidence!)];
  const refusal = /\b(?:won['’]t|will not|refuses?|still bar|block(?:s|ed)? (?:the )?(?:way|path|lane))\b/i;
  const fixed = /\b(?:neither stands down|will not let|will not yield|refuses to stand down|cannot be persuaded)\b/i;
  if (!fixed.test(battle.opposition) || !statements.some(s => refusal.test(s))) return;
  // Do not disclose a hidden adversary or treat a bystander's refusal as
  // the opposition. Require a public identification and a contested object.
  const opponents = plan.npcs.filter(n => n.areaId === view.areaId && n.name.split(" ")[0].length >= 2 &&
    command(battle.opposition).split(" ").includes(command(n.name).split(" ")[0]) &&
    statements.some(s => command(s).split(" ").includes(command(n.name).split(" ")[0])));
  if (opponents.length !== 1) return;
  const name = opponents[0].name.split(" ")[0];
  if (localContacts(plan,memory,view,name).length !== 1) return;
  const obstacle = ["gate","shutter","bridge","door","passage"].find(target =>
    command(battle.opposition).split(" ").includes(target) &&
    statements.some(s => refusal.test(s) && command(s).split(" ").includes(target) &&
      command(s).split(" ").includes(command(name)) && !/\b(?:no longer|steps? aside|stands? down|lets? you pass)\b/i.test(s)));
  if (!obstacle) return;
  const lead = obligation ? "The repairs can be organized afterward. " : "";
  const question = `${lead}${name} still bars the ${obstacle}. Do you confront the opposition, prepare here or withdraw?`;
  return {question,suggestions:[`Confront the opposition at the ${obstacle}`,"Look for a safer approach","Withdraw for now"],
    suggestionChecks:[null,null,null]};
}

// Project witnessed arrivals for narration only. Keep authored NPC indexes
// stable and never write a party's current positions into its saved plan.
export function witnessedCast(plan:CampaignPlan,memory:NarrativeMemory|undefined,audience:string[]):CampaignPlan {
  const locations=memory?.relationships?.filter(r=>r.facet==="location" && r.areaId &&
    audience.length && audience.every(id=>r.witnesses.includes(id)) && !superseded(memory,r.quote));
  if (!locations?.length) return plan;
  return {...plan,npcs:plan.npcs.map((npc,index)=>{
    const moved=locations.find(r=>r.npc===index);
    return moved?.areaId ? {...npc,areaId:moved.areaId} : npc;
  })};
}

// Cache only static area preparation. Never cache a party's facts, history,
// eligibility, private knowledge or mutable mechanism state.
const packets = new WeakMap<CampaignPlan, Map<string,string>>();
export function scenePacket(plan: CampaignPlan, area: CampaignPlan["areas"][number], mode: string) {
  const local = area.id;
  const key = JSON.stringify([local,mode]);
  const cache = packets.get(plan) ?? new Map<string,string>();
  const cached = cache.get(key);
  if (cached) return cached;
  const conversation = mode === "conversation";
  const packet = JSON.stringify({
    mode, location: area.name, description: arrivalDescription(plan,area), discovery: area.discovery,
    continuity:conversation ? "Keep witnessed reactions and earlier answers true. Someone who reacted to a sound can be unsure of its words or source without denying they heard it." : undefined,
    geography: conversation ? undefined : area.geography,
    people: plan.npcs.flatMap((n,i) => n.areaId === local ?
      [{ index:i, name:n.name, role:n.role, voice:conversation ? n.portrayal : undefined,
        conversation: conversation ? n.conversation : undefined, offer:conversation ? n.offer : undefined }] : []),
    challenges: plan.mainStory.milestones.flatMap(m => m.skillChallenges?.flatMap(c =>
      challengeArea(plan,m.areaId,c) === local ? [{trigger:c.trigger,check:c.check,commands:c.commands}] : []) ?? []),
    traps: conversation ? undefined : plan.preparation?.traps.filter(t => t.areaId === local),
    routes: mode === "travel" ? plan.routes.filter(r => r.from === local || r.to === local) : undefined,
    aftermath: mode === "aftermath" ? plan.encounters.filter(e => e.areaId === local).map(e => e.prep?.aftermath) : undefined,
  });
  cache.set(key,packet);
  packets.set(plan,cache);
  return packet;
}

/** Index the existing prep, without inferring an arrival, discovery or puzzle attempt. */
// Match a physical task to one authored challenge for continuity guidance
// only. This is deliberately not proof of success or authority to take action.
function revisitedTask(plan:CampaignPlan,area:string,text:string,prior:NonNullable<NarrativeMemory["actions"]>) {
  const request=interpret(directRequest(text));
  if (/\b(?:another|new|other|different|second|again|now|instead)\b/i.test(text)) return false;
  if (!/^(?:catch|grab|hold|secure|lift|brace|stop|recover|repair|steady|rescue)$/.test(request.verb)) return false;
  const contains=(line:string,target:string)=>!!target && ` ${line} `.includes(` ${target} `);
  const local=plan.mainStory.milestones.flatMap(m=>m.skillChallenges?.filter(c=>challengeArea(plan,m.areaId,c)===area) ?? []);
  // A challenge's own commands establish equivalent verbs and target
  // descriptions. "Grab the loose coil of rope" can match "Catch the rope"
  // only when the same challenge also supplies "Grab" as an action.
  const matches=local.filter(c=>c.commands?.some(label=>interpret(label).verb===request.verb) &&
    c.commands.some(label=>contains(request.object,interpret(label).object)));
  if (matches.length!==1) return false;
  return prior.some(a=>{
    const first=interpret(directRequest(a.intent.split(/,?\s+(?:then|and)\s+/i)[0]));
    return matches[0].commands?.some(label=>{
      const {verb,object}=interpret(label);
      return first.verb===verb && contains(first.object,object) && contains(request.object,object) &&
        contains(command(a.evidence ?? ""),object);
    });
  });
}

// Recent public results are context, never suggested prose. Include nearby
// subjects: a trail, its destination and the object there may have different
// names even when the narrator keeps returning to the same detail.
export function recentInvestigations(memory:NarrativeMemory|undefined,location:string) {
  const results=new Set<string>();
  for(const a of memory?.actions??[]) {
    if(a.location!==location || !a.witnesses?.length || !a.evidence ||
        !["resolved","success"].includes(a.status) ||
        !/^(inspect|examine|investigate|search|study|look|follow|trace|read|check)$/.test(interpret(a.intent).verb) ||
        superseded(memory,a.evidence)) continue;
    results.add(a.evidence);
    if(results.size===5) break;
  }
  return [...results];
}

export function revisitedChecks(plan:CampaignPlan,area:CampaignPlan["areas"][number],memory:NarrativeMemory|undefined,
  actions:SkillCheckRound["actions"],immediateSuccess=false) {
  if (plan.length!=="one-off") return [];
  const submitted=new Set(actions.map(a=>a.actionId));
  const prior=memory?.actions?.filter(a=>a.location===area.name && !submitted.has(a.actionId) &&
    a.check && (a.status==="failure" || a.status==="success") && a.evidence && !superseded(memory,a.evidence));
  const latest=memory?.scenes[0];
  const relevant=immediateSuccess ? prior?.filter(a=>a.status==="success" && latest?.location===area.name &&
    latest.recent.at(-1)?.includes(a.evidence!) && !latest.danger) : prior;
  return relevant?.length ? actions.flatMap(({text},index)=>revisitedTask(plan,area.id,text,relevant) ? [index] : []) : [];
}

function needsLiveAftermath(plan:CampaignPlan,memory?:NarrativeMemory) {
  return plan.length==="one-off" && (memory?.mechanisms?.some(m=>m.outcome==="bypassed") ||
    !!memory?.commitments?.length || memory?.relationships?.some(r=>r.facet==="promise") ||
    memory?.actions?.some(a=>a.release));
}

// Both closing paths use the same public evidence. Keep a witnessed offer
// distinct from a promise even if it was recorded as an attitude change.
function endingAccounts(plan:CampaignPlan,memory:NarrativeMemory|undefined,seats:string[]) {
  const earlierTerms=witnessedTerms(memory,seats);
  const person=(npc:number)=>plan.npcs[npc]?.name;
  const relationships=memory?.relationships?.filter(r=>seats.length && seats.every(id=>r.witnesses.includes(id)) &&
    !superseded(memory,r.quote) && !earlierTerms?.accounts.some(a=>a.npc===r.npc && a.quote===r.quote))
    .map(({npc,facet,quote})=>({person:person(npc),facet,quote}));
  // A short action citation can end before the other person's answer.
  // Keep public replies distinct from promises, movement and transfers.
  const shared=(ids?:string[])=>seats.length>0 && seats.every(id=>ids?.includes(id));
  const lines=[
    ...memory?.scenes.flatMap(s=>shared(s.witnesses) ? [...s.recent].reverse() : []) ?? [],
    ...memory?.actions?.flatMap(a=>shared(a.witnesses) && seats.includes(a.playerId) &&
      (a.status==="resolved" || a.status==="success") && a.evidence ? [a.evidence] : []) ?? [],
  ];
  const replies=[...new Set(lines.filter(line=>/\b(?:says|replies|answers|calls|adds),? [“"][^“”"]+[”"]/iu.test(line) &&
    !superseded(memory,line)))].slice(0,6);
  return {relationships,dialogue:replies.length ? {replies,
    guidance:"These are earlier spoken words. Preserve answers and exchanges that already happened. A stated intention alone does not establish a later deed."} : undefined,
    earlierTerms:earlierTerms && {...earlierTerms,
    accounts:earlierTerms.accounts.map(({npc,kind,quote})=>({person:person(npc),kind,quote}))}};
}

type EndingRoute=NonNullable<NonNullable<CampaignPlan["mainStory"]["climax"]>["routes"]>[number];
function withoutAftermath(route:EndingRoute) {
  return {...route,objective:route.objective && {...route.objective,aftermath:undefined}};
}

function witnessedStations(plan:CampaignPlan,memory:NarrativeMemory|undefined,seats:string[],party:Character[]) {
  return memory?.mechanisms?.flatMap(m=>{
    if (!m.outcome || !seats.length || !seats.every(id=>m.witnesses?.includes(id)) || superseded(memory,m.progress)) return [];
    const station=plan.preparation?.puzzles[m.index];
    const location=plan.areas.find(a=>a.id===station?.areaId)?.name;
    if (!station || !location) return [];
    const operators=m.outcome==="solved" ? memory?.actions?.flatMap(a=>{
      if (a.location!==location || !["resolved","success"].includes(a.status) ||
          !a.evidence?.endsWith(m.progress) || !seats.includes(a.playerId) ||
          !seats.every(id=>a.witnesses?.includes(id)) || superseded(memory,a.evidence)) return [];
      const hero=party.find(h=>h.playerId===a.playerId);
      const moves=solvedMoves(station,m.progress,m.setting,a.intent);
      return hero && moves && puzzleActionEvidence(station,{index:m.index,kind:"solved",moves,quote:m.progress},
        characterNarrationName(hero,party),a.evidence) ? [a.evidence] : [];
    }) : undefined;
    return [{location,outcome:m.outcome,evidence:m.progress,
      ...(operators?.length===1 && {operation:operators[0]})}];
  });
}

function openingAccount(memory:NarrativeMemory|undefined,seats:string[]) {
  const opening=memory?.openingAccount;
  if (!opening || !seats.length || !seats.every(id=>opening.witnesses.includes(id))) return;
  const heard=opening.text.split("\n").filter(line=>!superseded(memory,line)).join("\n");
  if (heard) return {heard,guidance:"This happened earlier. Preserve observable traces unless events changed them. Keep reports attributed to their speakers. If accounts conflict, acknowledge the discrepancy without inventing a cause. Current positions and custody take precedence."};
}

function publicInspections(memory:NarrativeMemory|undefined,seats:string[]) {
  return memory?.actions?.flatMap(a=>{
    if (!seats.includes(a.playerId) || !seats.every(id=>a.witnesses?.includes(id)) ||
        !a.evidence || superseded(memory,a.evidence) || !["resolved","success"].includes(a.status) ||
        !/\b(?:inspect|examine|investigate|trace|study|compare|search)\b/i.test(a.intent) ||
        /[“”"]/.test(a.evidence)) return [];
    return [{location:a.location,evidence:a.evidence}];
  }).slice(0,4);
}

/** A paid or conditional victory needs narration, not another investigation.
 * Give the narrator the earned route and public receipts instead of the GM's
 * solution, unvisited scenes, hypothetical branches and private motives. */
export function publicPayoff(plan:CampaignPlan,areaId:string,memory:NarrativeMemory,party:Character[]) {
  const finale=memory.finale, proof=finale?.proof;
  if (plan.length!=="one-off" || !finale || !proof || proof.areaId!==areaId ||
      memory.actions?.some(openAction) || pendingRelease(plan,memory)) return;
  const seats=party.flatMap(h=>h.playerId ? [h.playerId] : []);
  const shared=(ids?:string[])=>seats.length>0 && seats.every(id=>ids?.includes(id));
  const route=plan.mainStory.climax?.routes?.[finale.route];
  const objective=route?.objective;
  if (!objective || objective.condition!==finale.condition || !shared(proof.witnesses) ||
      !seats.includes(proof.playerId) || superseded(memory,proof.quote)) return;
  const work=memory.actions?.filter(a=>shared(a.witnesses) && a.evidence && !superseded(memory,a.evidence) &&
    ["resolved","success"].includes(a.status) && !/^(withdraw|cancel|abandon)\b/.test(command(a.intent))) ?? [];
  if (!work.some(a=>a.actionId===proof.actionId && a.playerId===proof.playerId && a.evidence===proof.quote)) return;
  const ledger=memory.ledger?.filter(e=>shared(e.witnesses) && !superseded(memory,e.quote)) ?? [];
  // Repeat only an already witnessed name, never a private roster description.
  const location=plan.areas.find(a=>a.id===areaId)?.name;
  const opponents=plan.mainStory.climax?.requiredBattle?.identities ?? [];
  const defeated=plan.npcs.flatMap(n=>{
    const first=n.name.split(" ")[0];
    if (plan.npcs.filter(other=>other.name.split(" ")[0]===first).length!==1 ||
        party.some(h=>h.name.split(" ")[0]===first) ||
        !opponents.some(label=>command(label.split(",")[0])===command(n.name))) return [];
    const seen=memory.actions?.some(a=>a.location===location && shared(a.witnesses) && a.evidence &&
      !superseded(memory,a.evidence) && a.evidence.split(/(?<=[.!?])\s+/).some(line=>
        (line.startsWith(first+" ") || line.startsWith(n.name+" ")) &&
        /^(?:raises|bars|blocks|guards|threatens|attacks|refuses|wields)\b/i.test(line.slice(
          line.startsWith(n.name+" ") ? n.name.length+1 : first.length+1))));
    return seen ? [first] : [];
  });
  const image=liveRouteImage(plan,memory);
  return JSON.stringify({
    location,defeated,opening:openingAccount(memory,seats),
    ...(image && {publicAftermath:{image,direction:"This is the chosen route's public consequence. Include its personal exchange and changed routine in the separate closing paragraph. Respect witnessed changes and costs first. Keep unrelated promises separate and unresolved unless fulfilled."}}),
    releases:work.flatMap(a=>a.release ? [{location:a.location,evidence:a.evidence,
      lastLocation:memory.world?.find(f=>shared(f.witnesses) && command(f.subject)===`${command(a.release!.target)} location` &&
        !superseded(memory,f.quote))?.quote,
      limit:"Release alone does not establish transport or arrival. A witnessed leg only reaches its stated destination."}] : []),
    passengers:memory.transports?.filter(t=>shared(t.witnesses) && !superseded(memory,t.quote))
      .map(({group,status,quote})=>({group,status,quote})),
    completedStations:witnessedStations(plan,memory,seats,party),
    inspections:publicInspections(memory,seats),
    attribution:"Connect the final decision to one earlier contribution by a different hero when witnessed. Credit a station operation only to its recorded operator. Reading clues is separate. Preserve what inspections established, even if the motive or wider cause is unknown. Repeating instructions earns no extra advantage.",
    route:finale.route,result:objective.result,consequence:route.consequence,decision:proof.quote,
    ...endingAccounts(plan,memory,seats),
    costs:memory.mechanisms?.flatMap(m=>m.cost && shared(m.witnesses) ? [m.cost] : []),
    custody:memory.custody?.filter(c=>shared(c.witnesses))
      .map(({item,holder,mode,quantity,areaId})=>({item,holder,mode,quantity,areaId})),
    witnessedMoves:work.flatMap(a=>{
      const hero=party.find(h=>h.playerId===a.playerId);
      if (!hero || a.actionId===proof.actionId) return [];
      const evidence=a.evidence!.split(/(?<=[.!?])\s+/)[0];
      if (/[“”"]|\b(?:if|unless|might|not|never|tries|asks|says|offers|promises|plans)\b/i.test(evidence)) return [];
      const moved=[hero.name,hero.name.split(" ")[0]].some(name=>evidence.startsWith(name+" ") &&
        /^(?:carries|carried|brings|brought|delivers|delivered|escorts|escorted|hands over|handed over|[\p{L} ’'-]+ helps .+ aboard)\b/iu.test(evidence.slice(name.length+1)));
      return moved ? [{location:a.location,evidence}] : [];
    }).slice(0,6),
    battles:ledger.filter(e=>e.kind==="combat").map(e=>e.quote),
    discoveries:ledger.filter(e=>["discovery","deduction"].includes(e.kind)).slice(0,6).map(e=>e.quote),
    choices:ledger.filter(e=>["personal","branch","choice"].includes(e.kind)).slice(0,5).map(e=>e.quote),
    contributions:party.flatMap(h=>{
      const earlier=work.filter(a=>a.playerId===h.playerId && a.actionId!==proof.actionId);
      const action=earlier.find(a=>a.status==="success" || ledger.some(e=>e.quote===a.evidence)) ?? earlier[0];
      return action ? [{hero:h.name,location:action.location,evidence:action.evidence}] : [];
    }),
    direction:"Use only public events and this route's direct consequences. Keep apparatus at its recorded location and documents limited to witnessed details. Respect current custody and completed moves over earlier descriptions or requests. Keep the exact people in each move; never extend a rescue to another group or repeat a completed errand. Keep defeated opponents out of control; do not assume their survival or death. Show who gained and who paid, and how one earlier choice changes a familiar routine. Keep unproven causes, accusations and motives unresolved. No offstage discoveries, testimony, apologies or fulfillment of promises without evidence. End on a concrete image.",
  });
}

export function turnBrief(plan: CampaignPlan, progress: Progress, scene?: PartyScenes[number],
  memory?: NarrativeMemory, party: Character[] = [], battleWon?: boolean, actions: SkillCheckRound["actions"] = [], compact = false,
  activePlayMs?:number) {
  const submissions = actions.map(a => a.text).join(" ");
  const restrained=pendingRelease(plan,memory);
  const submitted = new Set(actions.map(a => a.actionId));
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
  const returning = recalled?.scene && memory?.scenes.find(s => s.witnesses.length && view.witnesses.every(id => s.witnesses.includes(id))) !== recalled.scene;
  const settled=settledPuzzles(memory,progress);
  const step=storyProgression(plan,memory,settled,area?.id,battleWon);
  const waiting=battleWon===false && ("puzzle" in step || step.phase==="route-battle");
  const routes = battleWon === false || storyStages?.slice(0, -1).some(stage => stage !== "resolved")
    ? [] : availableRoutes(plan, memory, storyStages ?? [], progress,view.witnesses) ?? [];
  const atClimax = !!area && area.id === climaxArea(plan);
  const choiceDue = atClimax && !memory?.finale &&
    routes.length > 1 && !routes.some(r => r.objective && objectiveCommand(submissions,r.objective));
  const visible = (witnesses: string[]) => view.witnesses.length > 0 && view.witnesses.every((id) => witnesses.includes(id));
  const direction=oneOffDirection(plan,memory,view.witnesses,activePlayMs,battleWon,waiting,atClimax);
  const redirect=waiting && atClimax && area && progressionQuestion(plan,step,area.id,
    plan.areas.filter(a=>memory?.scenes.some(s=>s.location===a.name && visible(s.witnesses))).map(a=>a.id));
  const accounts=direction && !scene && (battleWon || memory?.finale || !actions.length || storyStages?.at(-1)==="climax")
    ? endingAccounts(plan,memory,view.witnesses) : undefined;
  const liveAftermath=!!(restrained || needsLiveAftermath(plan,memory) || accounts?.earlierTerms);
  // A private turn can consume a public opportunity. Flag only the index of
  // the current request, never the previous actor, action, roll or dialogue.
  const checkAgain=direction && area ? revisitedChecks(plan,area,memory,actions) : undefined;
  const repeated=direction && actions.flatMap(a=>{
    const target=inspectionKey(a.text);
    if (!target) return [];
    const previous=memory?.actions?.find(p=>!submitted.has(p.actionId) && p.location===view.location &&
      p.witnesses && visible(p.witnesses) && p.evidence && !superseded(memory,p.evidence) &&
       ["resolved","success"].includes(p.status) && inspectionKey(p.intent)?.kind===target.kind &&
       inspectionKey(p.intent)?.subject===target.subject);
    return previous ? [previous.evidence] : [];
  });
  const blocked=blockedStations(plan,memory,settled);
  const puzzles = plan.preparation?.puzzles.flatMap((puzzle, index) =>
    puzzle.areaId === area?.id && !settled.has(index) && !blocked.has(index) ? [{ index, title: puzzle.title }] : []);
  if (recalled) {
    // A previous visit establishes discoveries, not where people are standing now.
    if (recalled.scene) {
      recalled.scene = { ...recalled.scene, recent: returning ? [] : recalled.scene.recent.filter(s => !superseded(memory, s)),
        facts: recalled.scene.facts.filter(s => !superseded(memory, s)) };
    }
    recalled.callbacks = recalled.callbacks.filter(c => !superseded(memory, c.quote));
    // Keep detailed evidence local; resolved indices above apply across the whole world.
    recalled.puzzles = recalled.puzzles.filter(({ index }) => puzzles?.some((item) => item.index === index));
  }
  const changes = memory?.ledger?.some(e => e.areaId === view.areaId && visible(e.witnesses) && ["branch","combat","choice"].includes(e.kind));
  const arrival = !recalled?.scene ? "first" : recalled.scene.danger ? "urgent" : changes ? "changed"
    : memory?.actions?.some(a => a.location === view.location && a.status === "failure" && a.witnesses && visible(a.witnesses)) ? "setback" : "peaceful";
  const active = atClimax
    ? routes.find(r => actions.some(a => r.objective && objectiveCommand(a.text,r.objective))) : undefined;
  const priorArea = memory?.scenes.find(s => visible(s.witnesses))?.location;
  const pressure = battleWon === false && finaleHere(step,area?.id)
    ? plan.mainStory.climax?.requiredBattle : undefined;
  const roster=pressure && party.length ? rosterView(plan,plan.mainStory.climax!.encounterIndex,party.length,memory,view.witnesses) : undefined;
  const guard=area && guardedApproach(plan,area.id,memory,settled);
  const cleared=area && !guard && clearedGuard(plan,area.id,memory,settled);
  const focus=!scene && battleWon===false && routeFocus(plan,memory,view,step);
  const settledHere = [...settled].some(i => plan.preparation?.puzzles[i]?.areaId === view.areaId);
  const stations=direction && witnessedStations(plan,memory,view.witnesses,party);
  // Compact scene packets omit optional hooks and detour notes. Retrieve
  // matching local context privately; unlike an observation it may be gated.
  const targets=actions.flatMap(a=>{
    const text=directRequest(a.text);
    if(interpret(text).clarify || /[.!]\s*\S/.test(text)) return [];
    const target=command(text).match(/^(?:inspect|examine|study|check|look (?:closely )?at) (.+?)(?: (?:above|below|beside|by|in|on|for|under) .+)?$/)?.[1];
    return target && target.length>=3 ? [target] : [];
  });
  const context=compact && area && targets.length && !scene && !battleWon && !memory?.finale ?
    [...plan.sideStories.filter(s=>s.areaId===area.id).map(s=>s.hook),
      ...(plan.detourGuidance ?? "").split(/(?<=[.!?])\s+/).filter(s=>
        command(s).startsWith(`at ${command(area.name)} `) &&
        !plan.areas.some(other=>other.id!==area.id && ` ${command(s)} `.includes(` ${command(other.name)} `)))]
      .filter(s=>!superseded(memory,s) && targets.some(t=>` ${command(s)} `.includes(` ${t} `)))
      .slice(0,3) : [];
  // Supply the authored finding for a descriptive request without treating
  // a partial noun match as authority to resolve the player's action.
  const findings = area?.observations?.flatMap(o => {
    if (o.requires || o.kind && !["inspect","read"].includes(o.kind) || superseded(memory,o.finding)) return [];
    if(memory?.world?.some(f=>o.subjects.some(s=>command(s).split(" and ").includes(command(f.subject))))) return [];
    return actions.some(a => /^(read|look|inspect|examine|study|check|search|compare)$/.test(interpret(directRequest(a.text)).verb) &&
      o.subjects.some(s => ` ${command(a.text)} `.includes(` ${command(s)} `))) ? [o.finding] : [];
  });
  // A rejected first draft changes nothing. Preserve visible evidence for
  // the retry without replaying a completed action or refilling a supply.
  const supply=area?.id===plan.openingAreaId && !scene && !battleWon && !memory?.finale &&
    !memory?.branchResults?.length && !memory?.custody?.length && !memory?.world?.length &&
    (memory && openingQuestionsOnly(area,memory,submitted,view.witnesses) || !memory?.actions?.some(a=>{
      if(submitted.has(a.actionId)) return false;
      const hero=party.find(h=>h.playerId===a.playerId);
      return !hero || a.status!=="deferred" || a.location!==area.name || a.check || a.conflict ||
        a.steps?.some(s=>s.done) || a.witnesses?.length!==view.witnesses.length ||
        !view.witnesses.every(id=>a.witnesses!.includes(id)) ||
        a.evidence!==unansweredQuote(characterNarrationName(hero,party),a.intent);
    })) && area.movingItems;
  const openingItems=supply && actions.some(a=>[supply.singular,supply.plural].some(label=>
    ` ${command(a.text)} `.includes(` ${command(label)} `))) &&
    ![supply.outside,supply.arrival,supply.motion].some(s=>s && superseded(memory,s)) ? {
      objects:supply.plural,source:supply.source,destination:supply.destination,arrival:supply.arrival,
      exterior:supply.outside,motion:supply.motion,concealed:supply.concealed,
      ifOpened:actions.some(a=>/^(?:i )?(?:catch and )?open (?:the |an? |one of the )?[\p{L} -]+[.!]?$/iu.test(a.text) &&
        [supply.singular,supply.plural].some(label=>` ${command(a.text)} `.includes(` ${command(label)} `)) &&
        !interpret(a.text).excluded && !interpret(a.text).condition)
        ? supply.inside : undefined,
      guidance:"Following and watching are free. Name the hero following the objects, then explicitly inspecting the requested detail. Use the visible findings. Each hero can catch a separate object. A single catch does not save the group. Reveal contents only after an actual opening."
    } : undefined;
  // Seeing the outside can lead to a later request to open one. Restore
  // only the contents for adjudication, never the original moving supply.
  const original=plan.areas.find(a=>a.id===plan.openingAreaId);
  const items=original?.movingItems;
  const laterOpening=items && !openingItems && !scene && !battleWon && !memory?.finale &&
    !superseded(memory,items.inside) && actions.flatMap((a,index)=>{
      if(!view.witnesses.includes(a.playerId) || !/^open the [\p{L} -]+[.!]?$/iu.test(a.text) ||
          interpret(a.text).condition || interpret(a.text).excluded ||
          /\b(?:or|then|unless|not|without)\b/i.test(a.text)) return [];
      const request=command(a.text).replace(/ and inspect its contents$/,"");
      const label=request.match(/^open ([\p{L}-]+) (?:labelled|labeled|marked) with ([\p{L} -]+)$/u);
      if(label ? label[1]!==items.singular || !` ${command(items.outside)} `.includes(` ${label[2]} `) :
          ![`open ${items.singular}`,`open caught ${items.singular}`].includes(request)) return [];
      const held=memory?.custody?.filter(c=>c.item===items.singular);
      if(held?.length) {
        if(held.length!==1 || !visible(held[0].witnesses) ||
            !party.some(h=>h.id===held[0].holderId && h.playerId===a.playerId) ||
            !memory?.actions?.some(r=>`prop:${r.actionId}`===held[0].objectId && r.status==="success" && r.check &&
              r.location===original?.name && /^catch (?!and open )/i.test(r.intent) && r.witnesses && visible(r.witnesses))) return [];
      } else if(!label || area!==original || memory?.branchResults?.length || memory?.world?.length ||
          !memory?.actions?.some(r=>r.location===area?.name && r.status==="resolved" && r.witnesses &&
            visible(r.witnesses) && /^(?:inspect|examine|follow) /i.test(r.intent) && r.evidence &&
            ` ${command(r.evidence)} `.includes(` ${label[2]} `) &&
            ` ${command(r.evidence)} `.includes(` ${command(items.plural)} `))) return [];
      return [index];
    });
  const entities = interactions(plan).filter(e => e.area === view.areaId);
  const contacts = localContacts(plan,memory,view,submissions);
  const answers=publicAnswers(plan,memory,view,actions);
  const followUps=readingFollowUps(plan,memory,view,actions);
  const bystanders=openingContacts(plan,memory,view,submissions);
  const operations = actions.map(a => {
    const parts = clauses(a.text);
    const request=command(directRequest(a.text));
    const matches = entities.filter(e => e.aliases.some(alias =>
      request === alias || request.endsWith(` ${alias}`)));
    return {target:matches.length === 1 ? matches[0].id : undefined, ordered:parts.length > 1 ? parts : undefined,
      requestedTransfer:transfer(a.text)};
  });
  const conversation=/^(ask|speak|talk|offer|tell|negotiate|discuss|persuade|give|return|deliver|hand|pass|bring)$/.test(interpret(submissions).verb);
  const topics=conversation ? recalledAnswers(memory,view.location,view.witnesses,submissions) : [];
  const source = puzzles?.length === 1 && actions.length ? puzzleLead(plan,puzzles[0].index,memory,view) : undefined;
  const retry=direction && memory?.actions?.find(a=>submitted.has(a.actionId) && a.status==="deferred" &&
    a.location===view.location && a.witnesses && visible(a.witnesses) && a.evidence && !superseded(memory,a.evidence));
  const exchanges = pressure && memory?.actions?.filter(a => a.location === view.location && a.witnesses &&
    visible(a.witnesses) && !submitted.has(a.actionId) && a.evidence && !superseded(memory,a.evidence) &&
    /^(ask|offer|tell|talk|speak|persuade|negotiate|bargain|discuss)$/.test(interpret(a.intent).verb)).slice(0,3);
  const refusal = exchanges && exchanges.find(a => a.status === "denied" ||
    /\b(?:refuses?|declines?|won['’]t|will not|cannot allow)\b/i.test(a.evidence!));
  const escalated = pressure && pressure.escalation && memory?.actions?.some(a =>
    a.location === view.location && a.witnesses && visible(a.witnesses) && a.evidence?.includes(pressure.escalation));
  return [
    "## Private turn brief",
    "Use as a lookup, not a script. Of the background developments, only due events are new. Show the remaining effects of past events, never replay the original actions. Mention a settled bypass cost again only when it takes effect.",
    JSON.stringify({
      location: scene?.location ?? area?.name,
      opening:(!actions.length || conversation || actions.some(a=>/^(?:look|inspect|examine|search|study|investigate|ask|question|check|find)$/.test(interpret(a.text).verb)))
        ? openingAccount(memory,view.witnesses) : undefined,
      localStations:direction && !scene && area && !battleWon ? plan.preparation?.puzzles.flatMap((p,index)=>
        p.areaId===area.id && !blocked.has(index) && p.writtenSources?.length ?
          [{index,sources:p.writtenSources,settled:settled.has(index),
            device:p.mechanics?.keyBank ? "keys" : p.mechanics?.socketBoard ? "sockets" : undefined}] : []) : undefined,
      completedStations:stations?.length ? {receipts:stations,
        direction:"These results stand. Keep controls and sources at their recorded locations. Do not invent a repair, new control or missing clue. A repeat operation is blocked; explain the existing result."} : undefined,
      priorReadings:priorReadings(plan,memory,view,submissions).slice(0,3).map(r=>r.quote),
      changedOpportunity:checkAgain?.length ? {actions:checkAgain,
        direction:"The original incident has already played out. Do not restart it or repeat its check. Address the present task from what is visible now. Do not mention earlier actions or explain how the situation changed."} : undefined,
      bystanders:bystanders.length ? {seen:bystanders.map(w=>w.quote),
        guidance:"These witnesses are here. They can report what they saw or admit uncertainty. A shared job title does not establish a distant NPC's identity or knowledge."} : undefined,
      contactsHere: contacts.length ? {people:contacts.map(c => c.name),
        guidance:"Use their prepared roles. Resolve a direct search here. A blocked handoff does not make the recipient absent. Do not send the party back to the person who sent them."} : undefined,
      readingFollowUps:followUps.length ? {followUps,
        guidance:"Private conditional answers. Check the shared reading against requires and current speaker availability first. Only if satisfied, include the speaker's relevant lead. Do not send heroes back to reread the same text."} : undefined,
      publicAnswers:answers.length ? {answers,
        guidance:"These speakers know and freely share these facts. Answer the relevant parts of each question, including any known way forward. Do not deny knowledge they have. Distinguish knowing a route from guaranteeing its safety. Leave unrelated details unspoken."} : undefined,
      proposedOnly: operations.some(o => o.target || o.ordered || o.requestedTransfer) ? operations : undefined,
      benefits: memory?.benefits?.filter(b => !b.spent && b.areaId === view.areaId && visible(b.witnesses)).map(b => b.consequence),
      custody: memory?.custody?.filter(c => visible(c.witnesses))
        .sort((a,b) => Number(command(submissions).includes(b.item))-Number(command(submissions).includes(a.item))).slice(0,8)
        .map(({item,holder,mode,owner,quantity,areaId}) => ({item,holder,mode,owner,quantity,areaId})),
      alreadyDiscussed: topics.length
        ? {topics,scope:"Past answers heard by the heroes. Keep each speaker at their recorded location. Other people do not inherit that knowledge.",
          followUp:pressure ? "Honor existing concessions. A fixed limit stays fixed. Do not repeat gestures or invite another version of the same request." :
          "Honor the specific answer already given. Do not ask again for settled consent or extend it to another offer. An agreement does not move an object. If nothing changed, identify who can help or what evidence would change their mind."} : undefined,
      visibleFindingsIfExamined: findings?.length ? findings : undefined,
      sharedInspection:findings?.length && actions.length>1 && operations.some(o=>o.ordered) ?
        "Several heroes may examine the same visible object. Give each a paragraph naming the hero, the objects and each requested verb in order. If someone reads aloud, show what they read. State when a requested detail is absent. Do not ask which step comes first when the order is clear." : undefined,
      inspectionContext:context.length ? {notes:context,
        guidance:"Private setup only. Check timing, visibility and later changes first. Describe the requested visible detail to everyone examining it. Do not reveal hidden causes or complete optional tasks."} : undefined,
      requestedTests:findings?.length && actions.some(a=>/\band (?:test|check|measure)\b/i.test(a.text)) ?
        "If a hero asks to inspect and test, describe the test they actually perform and its observable result. Watching alone does not perform a test. If unsafe or impossible, explain why and leave that step open." : undefined,
      openingItems,
      laterOpening:items && laterOpening && laterOpening.length ? {actions:laterOpening,ifOpened:items.inside,
        guidance:"Only if access is established and the hero actually opens this object, describe these contents. Do not renew motion or award a catch."} : undefined,
      availableLead: source && {lead:source.lead,suggestion:source.suggestion, direction:"After answering, offer this source if still unread or unheard. Never give its answer before the party consults it."},
      transition: priorArea && priorArea !== view.location ? `Bridge from ${priorArea} to ${view.location} with one physical landmark. Account for belongings and unfinished work.` : undefined,
      clearedApproach:cleared ? {result:cleared.notice,
        instruction:"The combat victory supersedes the negotiation alternative. Do not invent a reply, new permission or return to duty by defeated defenders. If addressed, show the unanswered request and the available exit. Wait for travel."} : undefined,
      guardedApproach:guard && {objective:guard.objective,trigger:guard.prep?.trigger,
        passage:guard.prep?.passage && {request:`Ask the ${guard.prep.passage.defenders} for passage`,
          limit:guard.prep.passage.boundary,
          guidance:"Only an action with passageCheck:true grants entry. Other checks may earn information or trust, never permission. If a different appeal leaves entry unresolved, offer the exact request as a separate choice. Until entry is granted do not narrate anyone stepping aside or authorizing travel."},
        direction:"This is a guarded crossing before the climax. Negotiation can reveal motives or improve preparations. Do not promise passage for an invented errand, pledge or check. If refused, offer confrontation, preparation or retreat. Wait for the party to act."},
      unresolvedApproach:focus && focus.observations>=approachThreshold && step.phase==="route-battle" ? {
        trigger:plan.encounters[step.encounter].prep?.trigger, witnessedPlace:focus.place,
        direction:"Resolve the submitted action first. Honor earned concessions and preparation. Check the trigger against what the party actually does. If still talking in circles, offer a different approach based on shared observations. Respect a choice to disengage. Never reveal the trigger or start a fight for asking."} : undefined,
      pressure: pressure && { opposition: roster?.opposition ?? pressure.opposition, opponentCount:roster?.opponentCount,
        escalation: escalated ? "Already happened. Keep its effects." : pressure.escalation,
        priorRefusal:refusal && {proposal:refusal.intent,answer:refusal.evidence},
        decision:plan.mainStory.climax?.decision, leverage:roster?.approach?.leverage ?? pressure.leverage,
        prerequisite:roster?.approach?.outcome,
        direction: refusal || exchanges && exchanges.length >= 2
          ? "Answer now. Honor earned cooperation and state its limit. Never suggest an invented prerequisite could change a fixed refusal. If delayed, show the prepared escalation once. Offer a concrete way to confront the opposition or withdraw; never decide for them."
          : "Show the foe contesting this action and state their hard limit now. Offer a concrete way to face the opposition, prepare here or withdraw. Do not make a future repair or fundraising obligation a prerequisite to acting now." },
      oneOff: direction,
      retry:retry ? {prior:retry.evidence,direction:"The owner has tried again. Resolve the stated operation against current conditions now. If blocked, name the concrete obstacle and offer a different reachable approach. Ask only for a missing choice. Do not repeat the same deferral."} : undefined,
      revisiting:repeated?.length ? {prior:repeated,direction:"Check for a real change first. Otherwise confirm the prior finding briefly and offer one different witnessed lead. Do not repeat a check for the same information."} : undefined,
      endingEvidence:accounts ? {
        objective:quest?.title,
        earlierTerms:accounts.earlierTerms,
        dialogue:accounts.dialogue,
        inspections:(battleWon || memory?.finale) && publicInspections(memory,view.witnesses),
        contributions:party.flatMap(hero=>{
          if (!hero.playerId || !view.witnesses.includes(hero.playerId)) return [];
          const work=memory?.actions?.filter(a=>a.playerId===hero.playerId && a.witnesses && visible(a.witnesses) &&
            ["resolved","success"].includes(a.status) && !/^(withdraw|cancel|abandon)\b/.test(command(a.intent)) &&
            a.evidence && !superseded(memory,a.evidence)) ?? [];
          const evidence=(work.find(a=>a.status==="success" || memory?.ledger?.some(e=>visible(e.witnesses) &&
            ["personal","choice","branch"].includes(e.kind) && e.quote===a.evidence)) ?? work[0])?.evidence;
          return evidence ? [{hero:hero.name,evidence}] : [];
        }),
        costs:memory?.mechanisms?.flatMap(m=>m.cost && m.witnesses && visible(m.witnesses) ? [m.cost] : []),
        reactions:accounts.relationships?.filter(r=>["grievance","favor","trade","availability"].includes(r.facet)),
        choices:memory?.ledger?.filter(e=>visible(e.witnesses) && ["choice","branch","personal"].includes(e.kind) &&
          !superseded(memory,e.quote)).slice(0,4).map(e=>e.quote),
        direction:"At closure, name what was achieved and what was lost or left undone. Connect the paid price and an earlier choice to someone's changed routine. Honor the actual status of obligations. End on a concrete image."} : undefined,
      momentum: plan.length !== "one-off" && memory?.pace?.some(p => visible(p.witnesses) && p.streak >= 2)
        ? "Use a witnessed discovery now. Let someone act on it. Offer a route or immediate choice rather than another interview." : undefined,
      arrival: (!recalled?.scene || returning) && area?.arrivals ? area.arrivals[arrival] : undefined,
      dramaticPurpose: settledHere || atClimax && (waiting || battleWon) ? undefined : compact ? area?.scene?.goal : area?.scene,
      localAgendas: plan.npcs.flatMap(({ areaId, agenda }, npc) =>
        area && areaId === area.id && agenda && (!compact || /^(?:ask|offer|tell|speak|talk)/i.test(submissions)) ? [{ npc, ...agenda }] : []),
      requiredBattle: battleWon === undefined ? undefined : battleWon
        ? "Won. Carry the victory forward. The defeated opposition no longer blocks the objective. Discard their earlier threats and demands. Preserve unrelated hazards, costs and promises."
        : waiting ? `Not won. No successful ending yet. Do not stage the final confrontation yet. Resolve the current request first. ${
          redirect || (step.phase==="route-battle" ? "The earlier encounter remains unresolved." : "An earlier puzzle still requires a solution or accepted bypass.")}`
        : "Not won. No successful ending yet. Failure or abandonment remains possible.",
      remembered: compact && recalled ? {scene:recalled.scene && {...recalled.scene,recent:undefined},
        callbacks:recalled.callbacks.slice(0,2), puzzles:recalled.puzzles} : recalled,
      ...directorBrief(plan, memory, view, party, battleWon === true || storyStages?.at(-1) === "climax", submissions),
      people: memory?.relationships?.filter(({ npc, facet, witnesses }) => (!witnesses.length || visible(witnesses)) &&
        (!compact || !witnesses.length || ["availability","location","promise"].includes(facet)) &&
        (plan.npcs[npc]?.areaId === area?.id || ["availability", "location", "promise"].includes(facet)))
        .sort((a,b) => Number(b.facet === "promise") - Number(a.facet === "promise")).slice(0, 12)
        .map(({ witnesses, ...entry }) => ({ ...entry, known: visible(witnesses), outdatedBelief: superseded(memory, entry.quote) || undefined })),
      mechanisms: memory?.mechanisms?.filter(({ index,setting }) => (!settled.has(index) || setting) && plan.preparation?.puzzles[index]?.areaId === area?.id)
        .map((item) => item.witnesses && !visible(item.witnesses) ? {index:item.index,completedSteps:item.completedSteps,locked:item.locked}
          : superseded(memory, item.progress) ? { ...item, progress: undefined } : item),
      paidCosts:memory?.mechanisms?.flatMap(m=>m.cost && m.witnesses && visible(m.witnesses) &&
        (battleWon || plan.preparation?.puzzles[m.index]?.areaId===view.areaId) ? [m.cost] : []),
      due: memory?.developments?.flatMap(({ index, shown }) => {
        const change = plan.preparation?.developments?.[index];
        return !shown && change && change.areaId === area?.id && !superseded(memory, change.change)
          ? [{ index, change: change.change, npc: change.npc }] : [];
      }),
      outstanding: memory?.actions?.filter((action) => !submitted.has(action.actionId) && openAction(action) && view.witnesses.includes(action.playerId) &&
        (!action.witnesses || visible(action.witnesses)) &&
        (action.location === view.location || action.status === "interrupted")).slice(0, 12)
        .map(({controlSnapshot,...action})=>action),
      achieved: memory?.finale && {route:memory.finale.route,condition:memory.finale.condition},
      remainingTask:restrained && `The ${restrained} still needs release. If requested and successful, show the actor freeing the named subject in a direct sentence. Do not infer travel or arrival.`,
      choiceDue: choiceDue ? "Before handing back play, show every eligible path through visible evidence. Explain how each works and what changes for whom. Suggestions MUST use the exact objective.commands strings without elaboration. If a submission resembles an objective but has no requiredResult, ask for confirmation with the exact command; do not narrate success." : undefined,
      requiredResult: active?.objective && `Show the acting hero performing the command with its verb and object, then this exact sentence in the same paragraph: ${active.objective.result} Otherwise use blocked or denied.`,
      humanConsequence: liveAftermath ? undefined :
        (active?.objective ?? (memory?.finale && plan.mainStory.climax?.routes?.[memory.finale.route]?.objective))?.aftermath,
      eligibleEndings: (choiceDue || active || memory?.finale ? routes : []).map((route) =>
        ({ index: plan.mainStory.climax?.routes?.indexOf(route), ...(liveAftermath ? withoutAftermath(route) : route) })),
      journal: quest && { title: quest.title, lastUpdate: quest.updates?.filter(({ text }) => !superseded(memory, text)).at(-1)?.text },
      milestone: act && { index, stage: storyStages?.[index], objective: act.objective,
        fallback: !battleWon && area && act.areaId===area.id && act.clue?.fallback &&
          !superseded(memory,act.clue.fallback) ? {
            source:act.clue.fallback,
            guidance:"Honor this access when the players investigate. Show what they can observe, not a solution or a completed step. Keep any prices conditional."
          } : undefined,
        evidenceSource: !storyStages?.[index] || storyStages[index] === "lead" ? act.clue?.discovery : undefined },
      localPuzzleReferences: puzzles?.length ? puzzles : undefined,
      resolvedPuzzleIndices: settled.size ? [...settled] : undefined,
    }),
  ].join("\n");
}

/** Keep array positions stable for tools and journals. Distant locations retain a routing index. */
export function sceneBlueprint(plan: CampaignPlan, progress: Progress, scene?: PartyScenes[number], recent = "",
  encounters: unknown[] = plan.encounters, memory?: NarrativeMemory, battleWon=false,audience:string[]=[]) {
  const local = plan.areas.find(({ id, name }) => scene
    ? name.toLowerCase() === scene.location.trim().toLowerCase() : id === progress.currentAreaId);
  const act = progress.storyStages?.findIndex((stage) => stage !== "resolved") ?? -1;
  const focus = new Set([local?.id, plan.mainStory.milestones[act]?.areaId]);
  const text = recent.toLowerCase();
  for (const area of plan.areas) if (text.includes(area.name.toLowerCase())) focus.add(area.id);
  const settled = settledPuzzles(memory, progress);
  const step=storyProgression(plan,memory,settled,local?.id,battleWon);
  const waiting=waitingFor(plan,step)?.title ?? (step.phase==="route-battle" ? "earlier encounter" : undefined);
  const blocked=blockedStations(plan,memory,settled);
  const liveAftermath=needsLiveAftermath(plan,memory);
  const routes=battleWon && plan.mainStory.climax?.routes?.some(r=>r.requiresHandoff)
    ? availableRoutes(plan,memory,progress.storyStages??[],progress,audience) : undefined;
  const prep = plan.preparation;
  return {
    ...plan,
    // Optional sites are resolved by nearby.ts. Never prompt the narrator
    // with unused triggers, safe approaches or undiscovered contents.
    nearby:undefined,
    areas: plan.areas.map(({ id, name, pronunciation, scene: _scene, observations: _observations, arrivals: _arrivals, movingItems: _movingItems, jointCleanup: _cleanup, geography, ...area }) => focus.has(id) ? { id, name, ...area, geography: id === local?.id ? geography : undefined } : { id, name }),
    npcs: plan.npcs.map(({ areaId, name, role, pronunciation, agenda, conversation, ...npc }) =>
      focus.has(areaId) || text.includes(name.toLowerCase()) ? { areaId, name, role, ...npc, conversation: areaId === local?.id ? conversation : undefined } : { areaId, name, role }),
    mainStory: {
      ...plan.mainStory,
      ...(waiting ? {climax:undefined} : plan.mainStory.climax &&
        {climax:{...plan.mainStory.climax,routes:plan.mainStory.climax.routes?.map(r=>
          r.requiresHandoff && !routes?.includes(r) ? {objective:undefined} : liveAftermath ? withoutAftermath(r) : r)}}),
      milestones: plan.mainStory.milestones.map((item, i) =>
        i === act || focus.has(item.areaId) ? item : { areaId: item.areaId, objective: item.objective }),
    },
    encounters: plan.encounters.map((item, i) => {
      if (memory?.defeatedEncounters?.includes(i)) return {areaId:item.areaId,defeated:true};
      const passage=encounterPassage(plan,memory,i);
      if (passage) return {areaId:item.areaId,defeated:false,
        access:passage.grant ? "Party granted passage" : "Party went around this encounter"};
      return waiting && (i === plan.mainStory.climax?.encounterIndex || step.phase==="route-puzzle" && i===step.encounter)
      ? {areaId:item.areaId,waitingFor:waiting} : item.areaId === local?.id
      ? encounters[i] : { areaId: item.areaId, kind: item.kind, objective: item.objective, trigger: item.prep?.trigger,
        monsterKeys: i === plan.mainStory.climax?.encounterIndex ? (encounters[i] as typeof item)?.monsterKeys : undefined };
    }),
    sideStories: plan.sideStories.filter(({ areaId }) => focus.has(areaId)),
    preparation: prep && {
      ...prep,
      developments: undefined,
      branches: undefined, mysteries: undefined, invitations: undefined, history: prep.history.slice(0, 2),
      puzzles: prep.puzzles.map((item, index) => settled.has(index) ? { areaId: item.areaId, settled: true } : blocked.has(index) ? {areaId:item.areaId,inaccessible:true} : item.areaId === local?.id ? { ...item, solution: item.mechanics?.moves ? undefined : item.solution,
        mechanics:plan.length==="one-off" && item.mechanics?.moves && item.writtenSources &&
          /^(?:inspect|study|examine|read|compare|review|ask|recall|look at|check) /.test(command(recent)) &&
          !interpret(recent).clarify ? {orientation:item.mechanics.orientation,rule:item.mechanics.rule,bypassCost:item.mechanics.bypassCost}
          : item.mechanics && {...item.mechanics,keyBank:undefined} }
        : { areaId: item.areaId, title: item.title }),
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
  const mixed=actions.length>1 && actions.every(a=>command(a.text)===command(actions[0].text)) &&
    actions.every(a=>recordedChecks.some(r=>r.playerId===a.playerId)) &&
    new Set(recordedChecks.filter(r=>actions.some(a=>a.playerId===r.playerId)).map(r=>r.success)).size>1;
  return JSON.stringify({
    simultaneous: actions.length > 1
      ? "Check for competing uses of one object. Resolve in causal order. Never assume extra material, time or capacity to make both work. If order matters and is unknown, ask before the irreversible step."
      : undefined,
    sharedResult:mixed ? "The same task has mixed rolls. Keep the individual successes and setbacks. Describe one consistent final state for the shared object. Make clear which part each person saved or lost, without inventing extra objects." : undefined,
    actions: actions.map((action, index) => {
      const previous = memory?.actions?.find((entry) => action.actionId === entry.actionId && !openAction(entry));
      if (previous) return { index, hero: party.find(({ id }) => id === action.characterId)?.name,
        ruling: "Already complete. Do not repeat or record.", evidence: previous.evidence };
      const checks = recordedChecks.filter(({ playerId }) => playerId === action.playerId);
      const planned = action.plannedCheck;
      const parsed = interpret(action.text, action.playerId);
      return {
        index,
        interpretation: parsed.clarify || parsed.destination ? parsed : undefined,
        ...action,
        hero: party.find(({ id }) => id === action.characterId)?.name,
        recordedChecks: checks.map(({ summary }) => summary),
        passageCheck:checks.some(c=>action.actionId && c.skill==="persuasion" && c.success &&
          c.challengeId?.match(/^passage:\d+:(.+)$/)?.[1]===action.actionId) || undefined,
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
  if (inCombat) return Object.fromEntries(Object.entries(tools).filter(([name]) => name !== "inspire_in_exploration"));
  const available = Object.fromEntries(Object.entries(tools).filter(([name]) => !combatOnly.has(name)));
  if (!party.some(hasEyesOfTheRuneKeeper)) delete available.eyes_of_the_rune_keeper;
  if (!party.some(hero => hero.className === "bard")) delete available.inspire_in_exploration;
  if (!party.some(hero => hero.className === "ranger" && hero.supplies?.favoredTerrains?.length)) delete available.natural_explorer;
  if (!party.some(hero => hero.className === "ranger" && hero.level >= 3)) delete available.primeval_awareness;
  const cast = available.cast_spell;
  if (!cast || typeof cast !== "object" || !("inputSchema" in cast) || !(cast.inputSchema instanceof z.ZodObject)) {
    return available;
  }
  const known = new Set<string>(party.flatMap(hero =>
    [...characterSpells(hero), ...bookRituals(hero), ...atWillInvocationSpells(hero)].map(({ key }) => key)));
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
