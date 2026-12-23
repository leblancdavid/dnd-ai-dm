import {createHash} from "node:crypto";
import {explorationCoda} from "./site-graph";
import { campaignConclusion, campaignProgress, type CampaignPlay, type CampaignPlan, type CampaignProgress, type Character,
  type NarrativeMemory, type StoryStage, type SkillCheckRound } from "@dnd/shared";
import type { StoryUpdate } from "./story-memory";
import { npcPresence } from "./story-presence";
import { readyGroups, groupInvitation } from "./story-transport";
import { publicAftermath } from "./one-off";
import { preparedClosingScene } from "./prepared-adventure";
import { missionReceipt, teamBonus } from "./story-roster";
import { recordDetour, travelObstacle, travelParty } from "./story-route";
import { preparations,readyRoute } from "./story-readiness";
import { preparedSequence, command, completed, completedIntent, directRequest, interpret, matchesAction, objectiveCommand, subjectMatch, checkSetback, witnessedResult, confirmsVerb, causalResult, followThrough, helpAndAsk, nonEvent, thwarted } from "./story-intent";
import { clauses, contestedActions, deliveryTarget, gatheredShares, permissionRequest, reciprocal, recordTransfer, servingQuote, sharedServing, stepEvidence, transfer, transferEvidence } from "./story-operations";
import { applyFollowUps, branchEffects, climaxArea, localContacts, oppositionAt, witnessedTerms } from "./story-director";
import { commitsChoice, preparedMove, requestsControl } from "./story-puzzles";
import { heroStatus } from "./story-benefits";
import { characterNarrationName } from "./story-narration";
import { caughtBeforeDeadline } from "./moving-items";
import { keyOf } from "./story-intent";
import { contained, settledPuzzles } from "./story-progression";
export { keyOf, settledPuzzles };
export { pendingBattlePuzzle } from "./story-progression";

export const emptyMemory = (): NarrativeMemory => ({ scenes: [], callbacks: [], puzzles: [] });
export function unverifiedEnding(text: string) {
  if (/\b(?:every (?:home|family|villager)|all (?:homes|families|villagers)|everyone|the (?:town|village|city|kingdom)) (?:is|are) (?:now |finally )?(?:safe|saved|out of danger)\b/i.test(text)) return true;
  return /\b(?:(?:the |your )?(?:campaign|adventure|quest|main objective|journey) (?:is (?:now )?(?:complete[d]?|over|accomplished|won|lost)|ends here|comes to an end)|(?:you|the heroes|the party) (?:have |has )?(?:won|completed|failed) (?:the|your) (?:campaign|quest|adventure)|the town is saved|and so ends (?:your|the) (?:story|adventure))\b|^the end[.!]?$/im.test(text);
}

/** Normalize common restatements, keeping the object and distinguishing actions. */
export function decisionKey(text: string) {
  return keyOf(text).replace(/\bdoorway\b/g, "door")
    .replace(/\bsentry\b/g, "guard").replace(/\bget (?:past|by|around)\b/g, "pass")
    .replace(/\b(?:sealed|locked|barred)\b/g, "closed")
    .replace(/\b(?:inspect|investigate|examine|study|search|look at|check)\b/g, "inspect")
    .replace(/\b(?:speak to|talk to|ask|question)\b/g, "ask")
    .replace(/\b(?:a|an|the|you|your|what|do|would|like|to|about|how|will|with|proceed|now|next|then|want|can)\b/g, "")
    .match(/[\p{L}\p{N}]+/gu)?.join(" ") ?? "";
}

export function checkDisposition(round: SkillCheckRound, entries: StoryUpdate["outcomes"],actors?:string[]) {
  // Results identify a seat, not an array position. An ambiguous binding
  // must not let a single die authorize two submissions or an unrelated task.
  const ids=round.actions.flatMap(a=>a.actionId ? [a.actionId] : []);
  if (new Set(ids).size!==ids.length || new Set(round.actions.map(a=>a.playerId)).size!==round.actions.length)
    return "Use distinct action IDs and one submission per acting seat.";
  if (round.results.some(r=>!round.actions.some(a=>a.playerId===r.playerId)))
    return "Bind each recorded check to its own submitted action.";
  const disputed = contestedActions(round.actions,actors);
  if (entries?.some(e => disputed.has(e.action) && !["deferred","blocked","abandoned"].includes(e.status)))
    return "Conflicting intentions must be reconciled before either change can take effect.";
  for (const entry of entries ?? []) {
    const action = round.actions[entry.action];
    if (!action) return "Use submitted action indices.";
    const roll = round.results.find((item) => item.playerId === action.playerId);
    if (roll && /\b(?:DC\s*\d+|d20|natural (?:20|1)|rolls? (?:is |of )?\d+)\b/i.test(entry.quote))
      return "Show the physical result or the person's response. Keep the dice and difficulty in the roll display.";
    if (actors && ["resolved","success"].includes(entry.status) && round.actions.some((other,j) =>
      j !== entry.action && (reciprocal(action.text,other.text,actors[entry.action],actors[j]) ||
        reciprocal(other.text,action.text,actors[j],actors[entry.action])) &&
      !entries?.some(o => o.action === j && ["resolved","success"].includes(o.status))))
      return "Confirm both sides of the same handoff together or leave both pending.";
    if (entry.status === "success" && checkSetback(action.text,entry.quote)) {
      const guidance=roll?.success && helpAndAsk(action.text) && followThrough(action.text);
      if (guidance) return `Keep the successful physical check separate from the witness's reply. Use this exact structure: ${guidance}`;
      if (roll?.success && (roll.skill==="investigation" || roll.skill==="perception"))
        return `For action ${entry.action}, preserve the successful ${roll.skill} check. Cite only the sentence naming the hero, inspected target and concrete finding. Put remaining uncertainties and NPC dialogue in separate sentences; do not invent an explanation.`;
      if (roll?.success && roll.skill==="persuasion")
        return `For action ${entry.action}, cite only the sentence naming the hero and the specific concession won. Put dialogue, other refusals and remaining limits outside the citation. Keep every other hero's check separate.`;
      return "The quoted result describes a setback. Cite the actual success or correct the outcome.";
    }
    if (!roll && action.plannedCheck && entry.status !== "blocked") return "Request the planned skill check first.";
    if (roll?.success !== undefined && entry.status !== (roll.success ? "success" : "failure"))
      return "The outcome contradicts the recorded check. Use its exact success or failure status.";
    if (entries?.some(other => other !== entry && keyOf(other.quote) === keyOf(entry.quote) &&
        (!entry.together?.includes(other.action) || other.status !== entry.status))) return "Use distinct evidence for unrelated actions.";
    if (entry.status === "failure" && (!subjectMatch(action.text, entry.quote) ||
        !/\b(?:prevents?|prevented|keeps?|kept) (?:[\p{L}’'-]+ ){1,3}from (?:comparing|reading|identifying|seeing|hearing|examining|determining|reaching|finding)\b/iu.test(entry.quote.replace(/“[^”]*”|"[^"]*"/g,"")) &&
        !/\b(?:no|not|nothing|cannot|can’t|can't|fails?|unable|still|remains?|slips?|slides?|falls?|loses?|refuses?|resists?|eludes?|too|blocked|back|out of reach|unclear|unresolved|without|misses|breaks?|won't|doesn't|doesn’t)\b/i.test(entry.quote)))
      return "Name the attempted object and explain the failure or what remains unresolved.";
  }
  if (entries?.some(e => ["success","failure"].includes(e.status) &&
      !round.results.some(r => r.playerId === round.actions[e.action].playerId && r.success !== undefined)))
    return "Only a recorded roll can succeed or fail. Use resolved or blocked for an unrolled action.";
  return null;
}

type Condition=NonNullable<NarrativeMemory["world"]>[number]["condition"];
export function physicalCondition(subject:string,quote:string):Condition {
  const target=command(subject).replace(/ (?:state|condition)$/,"");
  const line=command(quote);
  if (!target || !line.startsWith(target+" ") || /\b(?:if|unless|would|might|could|seems|appears)\b/.test(line)) return;
  const state=line.slice(target.length+1).replace(/^(?:is |remains |stays |has been )?(?:still |now )?/,"");
  if (/^(?:cannot be opened|can t be opened|won t open|blocked)\b/.test(state)) return "obstructed";
  return state.match(/^(locked|barred|broken|jammed|destroyed|missing|disconnected|damaged|obstructed|consumed|prepared|connected|unlocked|repaired)\b/)?.[1] as Condition;
}

export function currentFact(memory: NarrativeMemory, subject: string, quote: string, witnesses: string[]) {
  const other = memory.world ?? [];
  const prior = other.find((entry) => keyOf(entry.subject) === keyOf(subject));
  const history = prior && prior.quote !== quote ? [...prior.history, prior.quote] : prior?.history ?? [];
  const unchanged = prior?.quote === quote;
  const version = unchanged ? prior.version ?? 1 : (prior?.version ?? (prior ? 1 : 0)) + 1;
  const audience = unchanged ? [...new Set([...prior.witnesses, ...witnesses])] : witnesses;
  const condition=physicalCondition(subject,quote);
  memory.world = [{ subject, quote, version, ...(condition && {condition}), witnesses: audience, history: history.filter((line) => line !== quote) },
    ...other.filter((entry) => entry !== prior)];
  if (prior && !unchanged) {
    const stale = (line?: string) => !!line?.includes(prior.quote);
    memory.scenes = memory.scenes.map((scene) => ({ ...scene,
      goal: stale(scene.goal) ? undefined : scene.goal, danger: stale(scene.danger) ? undefined : scene.danger,
      recent: scene.recent.filter((line) => !stale(line)), facts: scene.facts.filter((line) => !stale(line)) }));
    memory.callbacks = memory.callbacks.filter((item) => !stale(item.quote));
    memory.puzzles = memory.puzzles.map((puzzle) => ({ ...puzzle,
      clues: puzzle.clues.filter((line) => !stale(line)), progress: stale(puzzle.progress) ? undefined : puzzle.progress }));
  }
}

export function superseded(memory: NarrativeMemory | undefined, text: string) {
  return !!memory?.world?.some(({ history }) => history.some((line) => text.includes(line)));
}

/** Route explanations describe options, not transport. Only constrain a
 * concrete handover of an object witnessed at a unique other site. */
function remoteHandoff(plan:CampaignPlan,memory:NarrativeMemory|undefined,label:string) {
  if (plan.length!=="one-off" || !memory) return;
  const item=deliveryTarget(label);
  if (!item) return;
  const held=memory.custody?.filter(c=>c.item===item || c.item.endsWith(` ${item}`));
  const destination=plan.areas.find(a=>a.id===climaxArea(plan));
  if (held?.some(c=>c.areaId)) {
    const [prop]=held;
    if (held.length===1 && prop.areaId===destination?.id &&
        (prop.holderId && prop.mode!=="control" || memory.finale?.proof?.quote===prop.quote)) return;
    // An earlier arrival or a description cannot override newer custody.
    return {item,seen:held.length===1 ? memory.actions?.find(a=>a.evidence===prop.quote &&
      plan.areas.some(site=>site.id===prop.areaId && site.name===a.location)) : undefined};
  }
  const sites=plan.areas.filter(a=>wordsIn(a.geography?.objects ?? "",item));
  const site=sites[0];
  if (!memory.actions?.length || sites.length!==1 || site.id===climaxArea(plan)) return;
  const seen=memory.actions.find(a=>{
    if (a.location!==site.name || !a.witnesses?.includes(a.playerId) ||
        !["resolved","success"].includes(a.status) || !a.evidence || superseded(memory,a.evidence) ||
        !wordsIn(a.evidence,item)) return false;
    if (/^(?:inspect|examine|search|check|study|look at) /.test(command(a.intent)) &&
        wordsIn(command(a.intent).split(/ (?:for|from|about|near|beside|on) /)[0],item)) return true;
    // A local contact can point out the object without a formal inspection.
    // A question or quoted report about a distant object is not a sighting.
    const [question,reply]=a.evidence.split(/(?<=[.!?])\s+/);
    const gesture=reply?.replace(/ and says,? [“"].*$/i,".");
    return !!gesture && !/[“”"]/.test(question+gesture) && wordsIn(a.intent,item) &&
      command(question).endsWith(` ${item}`) && /\basks?\b/i.test(question) &&
      plan.npcs.some(n=>n.areaId===site.id && [n.name,n.name.split(" ")[0]].some(name=>
        wordsIn(question,name) && gesture.startsWith(name+" ") &&
        /^(?:glances toward|looks at|points to|points at|touches) it[.!]$/i.test(gesture.slice(name.length+1))));
  });
  if (!seen) return;
  if (destination && memory.actions.some(a=>a.location===destination.name && a.witnesses?.includes(a.playerId) &&
      ["resolved","success"].includes(a.status) && a.evidence && !superseded(memory,a.evidence) &&
      !/[“”"]/.test(a.evidence) && a.evidence.split(/(?<=[.!?])\s+/).some(line=>
        ["arrives here","is delivered here","rolls into view"].some(verb=>command(line)===`${item} ${verb}`)))) return;
  return {item,seen};
}

export function availableRoutes(plan: CampaignPlan, memory: NarrativeMemory | undefined, stages: (StoryStage | null)[],
  progress: Pick<CampaignProgress, "exploration">,witnesses:string[]=[]) {
  const puzzles = settledPuzzles(memory, progress);
  const routes = plan.mainStory.climax?.routes;
  // A saved, witnessed first step can make another route physically impossible.
  // This only excludes incompatible choices; it never finishes the action.
  const site = plan.areas.find(a => a.id === climaxArea(plan))?.name;
  const braced = site && memory?.actions?.some(a => a.location === site && a.status === "partial" &&
    a.witnesses?.includes(a.playerId) && a.evidence &&
    !/\b(?:if|would|could|unless|might|not|never|no longer)\b/i.test(a.evidence) &&
    !superseded(memory,a.evidence) && routes?.some(r => r.objective && preparedSequence(a.intent,r.objective,"") &&
      [command(r.objective.result),command(r.objective.result).replace(/^\p{L}+ holds /u,"it holds ")].some(result=>
        command(a.evidence!).endsWith(` ${result}`))));
  const required=preparations(plan);
  const ready=readyRoute(plan,memory);
  return routes?.filter(({ discovery, puzzle, blockedByEvent, objective, requiresHandoff },index) =>
    (!requiresHandoff || memory && deliveredKeepsake(plan,memory,witnesses,requiresHandoff)) &&
    (!required.some(p=>p.route===index) || ready===index) &&
    !objective?.commands.some(label=>remoteHandoff(plan,memory,label)) &&
    !objective?.commands.some(label=>memory?.world?.some(f=>{
      const target = command(f.subject).replace(/ (?:state|condition)$/,"");
      const state=f.condition ?? physicalCondition(f.subject,f.quote);
      if (!target || !` ${command(label)} `.includes(` ${target} `) || !state) return false;
      const repairs:Partial<Record<NonNullable<Condition>,string[]>>={
        locked:["unlock"],barred:["unbar"],broken:["repair","restore"],damaged:["repair","restore"],
        disconnected:["connect"],jammed:["free","repair"],obstructed:["clear","remove"]};
      return !["prepared","connected","unlocked","repaired"].includes(state) &&
        !repairs[state]?.includes(command(label).split(" ")[0]);
    })) &&
    !(braced && /\bopen without bracing\b/i.test(objective?.explanation ?? "")) &&
    (discovery === undefined || ["discovery", "climax", "resolved"].includes(stages[discovery] ?? "")) &&
    (puzzle === undefined || puzzles.has(puzzle)) &&
    (blockedByEvent === undefined || !memory?.developments?.some(({ index }) => index === blockedByEvent)));
}

/** Present the authored tradeoffs, not an outcome. Conditional and private
 * routes need the narrator's audience-specific treatment. */
export function victoryDecision(plan:CampaignPlan, memory:NarrativeMemory|undefined, stages:(StoryStage|null)[],
  progress:Pick<CampaignProgress,"currentAreaId"|"exploration">, won:boolean, witnesses:string[] = [],party:Character[]=[]) {
  if (!won || !plan.mainStory.climax?.requiredBattle || progress.currentAreaId !== climaxArea(plan) ||
      memory?.finale || stages.length !== plan.mainStory.milestones.length || stages.at(-1) !== "climax" ||
      stages.slice(0,-1).some(s => s !== "resolved")) return;
  const routes = availableRoutes(plan,memory,stages,progress,witnesses);
  const remote=plan.mainStory.climax.routes?.flatMap(r=>r.objective?.commands.map(label=>remoteHandoff(plan,memory,label)) ?? []).find(Boolean);
  if (routes?.length===1 && routes[0].objective?.explanation &&
      routes[0].discovery===undefined && routes[0].puzzle===undefined && !superseded(memory,routes[0].objective.explanation) &&
      !unverifiedEnding(routes[0].objective.explanation) && remote) {
    const reminder=remote.seen && witnesses.length && witnesses.every(id=>remote.seen?.witnesses?.includes(id))
      ? `You saw the ${remote.item} at ${remote.seen.location}. A handoff here needs someone to bring it first. ` : "";
    const question=`${reminder}${routes[0].objective.explanation} Do you take this approach or explore another option?`;
    if (question.length>500) return;
    return {playerId:null,question,
      suggestions:[routes[0].objective.commands[0],"Ask about other approaches"],suggestionChecks:[null,null]};
  }
  if (routes?.length===1 && readyRoute(plan,memory)!==undefined && routes[0].objective?.explanation &&
      !superseded(memory,routes[0].objective.explanation)) {
    const objective=routes[0].objective;
    return {playerId:null,question:`${objective.explanation} Do you commit to the prepared approach or hold back?`,
      suggestions:[objective.commands[0],"Hold back for now"],suggestionChecks:[null,null]};
  }
  if (!routes || routes.length<2 ||
      routes.some(r => r.discovery !== undefined || r.puzzle !== undefined ||
      !r.objective?.explanation || superseded(memory,r.objective.explanation))) return;
  const suggestions = routes.map(r => r.objective!.commands[0]);
  if (suggestions.some(s => !s || s.length > 160 || routes.filter(r => matchesAction(s,r.objective!.commands)).length !== 1)) return;
  const explanations = routes.map(r => r.objective!.explanation!.trim()
    .replace(/^After defeating the (?:opposition|defenders), ([a-z])/,(_,letter:string) => letter.toUpperCase()));
  const lead=contained(plan,memory) ? "The danger has passed." : "The battle is won.";
  const question = `${lead} One decision remains. ${explanations.join(" ")} Which do you choose?`;
  if (question.length > 500 || unverifiedEnding(question)) return;
  // A public proposal interrupted by battle is not a commitment. Give its
  // author first say before a different seat spends the last shared use.
  const resource=routes[0].objective?.resource;
  if(party.length && resource && routes.every(r=>resource===r.objective?.resource)) {
    const location=plan.areas.find(a=>a.id===progress.currentAreaId)?.name;
    const owners=new Set(memory?.actions?.flatMap(a=>{
      if(a.status!=="partial" || a.conflict || a.location!==location || !sameAudience(a,witnesses) ||
        !a.evidence || !canWithdraw(a) || !a.steps?.length) return [];
      const matches=routes.filter(r=>a.steps!.some(step=>!step.done &&
        objectiveCommand(step.text.replace(/^use it to /i,""),r.objective!)));
      return matches.length===1 ? [a.playerId] : [];
    }));
    const hero=owners.size===1 && party.find(h=>h.playerId && owners.has(h.playerId) && heroStatus(h)==="standing");
    if(hero && hero.playerId) {
      const reminder=`${characterNarrationName(hero,party)}, your earlier plan is still open. `;
      return {playerId:hero.playerId,question:reminder.length+question.length<=500 ? reminder+question : question,
        suggestions,suggestionChecks:suggestions.map(()=>null)};
    }
  }
  return {playerId:null,question,suggestions,suggestionChecks:suggestions.map(()=>null)};
}

/** Gate the result when spoken, before it can become a fact or be banked for a later checkpoint. */
export function objectiveError(play: Pick<CampaignPlay,"plan"|"progress"|"narrative">, areaId: string | null | undefined, stages: (StoryStage | null)[],
  won: boolean, round: SkillCheckRound | undefined, outcomes: StoryUpdate["outcomes"], actors?:string[],witnesses:string[]=[]) {
  const { plan, narrative, progress } = play;
  if (!plan || !round || !progress) return null;
  const eligible = availableRoutes(plan,narrative,stages,progress,witnesses);
  const selected = plan.mainStory.climax?.routes?.filter(({objective}) => objective && outcomes?.some(o =>
    round.actions[o.action] && completed(round,o.action,o.status) && objectiveCommand(round.actions[o.action].text,objective))) ?? [];
  if (!selected.length) return null;
  const objective = selected[0].objective!;
  for (const label of objective.commands) {
    const item=deliveryTarget(label);
    const held=item && narrative?.custody?.find(c=>c.areaId && (c.item===item || c.item.endsWith(` ${item}`)));
    if (held && outcomes?.some(o=>round.actions[o.action] && completed(round,o.action,o.status) &&
        objectiveCommand(round.actions[o.action].text,objective) && (held.holderPlayerId ?
          round.actions[o.action].playerId!==held.holderPlayerId : command(actors?.[o.action] ?? "")!==held.holder)))
      return "Only the current carrier can make this delivery. Record a handoff first.";
  }
  if (outcomes?.filter(o => completed(round,o.action,o.status) && (!actors || actors[o.action]) &&
      causalResult(round.actions[o.action].text,o.quote,objective,actors?.[o.action])).length !== 1)
    return "Quote the exact control and completed action followed by the prepared result, or leave the objective unresolved.";
  if (selected.length > 1 || narrative?.finale) return "Only one final approach can take effect. Respect any recorded result.";
  if (!won || areaId !== climaxArea(plan) || stages.slice(0,-1).some(s => s !== "resolved") ||
      !eligible?.includes(selected[0])) return "That approach is not available here yet. Show the obstacle and record blocked.";
  return null;
}

export function closingTurn(turn:{
  publicTable:boolean; actions:number; danger?:unknown; text:string; earnedQuote?:string;
  hadPendingFinale:boolean; next:NarrativeMemory;
}) {
  return turn.publicTable && turn.actions===1 && !turn.danger &&
    (!!turn.earnedQuote && turn.text===turn.earnedQuote ||
      turn.hadPendingFinale && !turn.next.actions?.some(openAction));
}

// A route can require a second physical act beyond its named control.
// Never infer a rescue from combat, access, or a prediction in the coda.
function releaseSubject(name:string,description?:string,objective?:string) {
  if (!objective || name===objective) return name;
  if (!description || !/^[\p{L} -]+$/u.test(name) || !name.endsWith(` ${objective}`) ||
      description.match(new RegExp(`\\b${objective}\\b`,"giu"))?.length!==1 ||
      /\b(?:other|another|second|different|decoy|model|false|pretend|instead)\b/i.test(name)) return;
  if (new RegExp(`(?:^|[.!?]\\s+)(?:the |an? )?${name} (?:is |stands |lies |sits |hangs )?(?:tethered|tied|bound|chained|shackled|caged|restrained)\\b`,"iu").test(description))
    return objective;
}

export function releaseRequest(intent:string,description?:string,objective?:string) {
  const target=intent.trim().match(/^(?:I )?(?:free|untie|release|untether|unbind|unshackle) (?:the )?([\p{L} -]+?)(?: from (?:the |its )?(?:tether|rope|post|chain|shackles|restraints|cage))?[.!]?$/iu)?.[1];
  if (!target || /\b(?:and|or|after|before|when|without|from)\b/i.test(target)) return;
  return releaseSubject(target.toLowerCase(),description,objective);
}

export function releaseTarget(intent:string,quote:string,actor:string,description?:string) {
  const requested=releaseRequest(intent);
  const [deed,...later]=quote.split(/(?<=[.!?])\s+/);
  if (!requested ||
      /\b(?:if|unless|not|cannot|never|might|could|would|fails?|tries|attempts?|pretends?)\b/i.test(`${intent} ${quote}`) ||
      /\b(?:still|remains?)\b/i.test(deed) ||
      /\b(?:tethered|tied|bound|chained|shackled|caged|restrained|trapped|reties|rebinds|recaptures|relocks|still held)\b/i.test(later.join(" ")) ||
      !deed.startsWith(actor+" ")) return;
  const result=deed.slice(actor.length+1);
  const named=result.match(/^(?:frees|unties|releases|untethers|unbinds|unshackles) (?:the )?([\p{L} -]+?)(?:[.!]| from [\p{L} -]+[.!]| by (?:unfastening|undoing|cutting|removing|loosening|unlocking|untying) (?:the |its )?[\p{L} -]+[.!]| and )/iu)?.[1].toLowerCase();
  if (!named) return;
  // Bind a descriptive reference to a unique, visibly restrained subject.
  // Never strip arbitrary modifiers from the player's or narrator's words.
  return releaseSubject(named,description,requested) ?? releaseSubject(requested,description,named);
}

export function pendingRelease(plan:CampaignPlan,memory:NarrativeMemory|undefined) {
  const finale=memory?.finale;
  if (!finale || plan.length!=="one-off") return;
  const route=plan.mainStory.climax?.routes?.[finale.route];
  const target=route?.approach.match(/\band (?:free|untie|untether|unshackle|unbind) the ([\p{L} -]+?)[.!]?$/iu)?.[1].toLowerCase();
  const area=plan.areas.find(a=>a.id===climaxArea(plan));
  if (!target || !area || !new RegExp(`\\b${target}\\b[^.!?]{0,50}\\b(?:tethered|tied|bound|chained|shackled|caged|restrained)\\b`,"iu").test(area.description)) return;
  if (!memory?.actions?.some(a=>a.release && releaseSubject(a.release.target,area.description,target)===target &&
      a.release.areaId===area.id && a.location===area.name &&
      ["success","resolved"].includes(a.status) && a.witnesses?.includes(a.playerId) &&
      finale.proof?.witnesses?.every(id=>a.witnesses!.includes(id)) && a.evidence &&
      !superseded(memory,a.evidence) && releaseTarget(a.intent,a.evidence,a.release.actor,area.description)===a.release.target)) return target;
}

export function releaseDecision(target:string) {
  return {playerId:null,question:`The ${target} is still restrained. What do you do?`,
    suggestions:[`Free the ${target}`,`Inspect the restraints`],suggestionChecks:[null,null]};
}

export function preparedRelease(plan:CampaignPlan,memory:NarrativeMemory,areaId:string,won:boolean,
  witnesses:string[],intent:string,actor:string) {
  const target=pendingRelease(plan,memory);
  const area=plan.areas.find(a=>a.id===areaId);
  const proof=memory.finale?.proof;
  if (!won || !target || !actor || !area || areaId!==climaxArea(plan) || proof?.areaId!==areaId ||
      !witnesses.length || !witnesses.every(id=>proof.witnesses?.includes(id)) ||
      intent.trim().replace(/[.!]$/,"").toLowerCase()!==`free the ${target}` ||
      area.description.match(new RegExp(`\\b${target}\\b`,"giu"))?.length!==1 ||
      !new RegExp(`\\b${target} (?:is |stands |lies |sits |hangs )?(?:tethered|tied|bound)\\b`,"iu").test(area.description) ||
      /\b(?:locked|trapped|jammed|requires?|unless|only if)\b/i.test(area.description) ||
      memory.actions?.some(a=>a.conflict && openAction(a) || a.release?.target===target) ||
      memory.scenes.some(s=>s.location===area.name && s.danger &&
        (oppositionAt(plan,areaId,s.danger)!==plan.mainStory.climax?.encounterIndex ||
          !witnesses.every(id=>s.witnesses.includes(id))))) return;
  const deed=`${actor} frees the ${target}.`;
  if (releaseTarget(intent,deed,actor,area.description)===target && !superseded(memory,deed)) return deed;
}

/** Only ask for a live coda after the same public, persisted proof that will
 * be checked again at commit. This never supplies a missing player decision. */
export function liveVictory(play:CampaignPlay,progress:CampaignProgress,stages:(StoryStage|null)[],
  won:boolean,witnesses:string[]) {
  const {plan,narrative}=play;
  const finale=narrative?.finale, proof=finale?.proof;
  if (!won || plan?.length!=="one-off" || !plan.mainStory.climax?.requiredBattle ||
      !finale || !proof?.areaId || proof.areaId!==progress.currentAreaId ||
      play.session.partyScenes?.length || !witnesses.length || !witnesses.includes(proof.playerId) ||
      proof.witnesses?.length!==witnesses.length || !witnesses.every(id=>proof.witnesses?.includes(id)) ||
      progress.quests[0]?.status!=="active" ||
      stages.length!==plan.mainStory.milestones.length || stages.at(-1)!=="climax" ||
      superseded(narrative,proof.quote)) return;
  const objective=plan.mainStory.climax.routes?.[finale.route]?.objective;
  if (!objective || endingError(play,progress,stages,"completed",finale.route,objective.result,won)) return;
  return {index:stages.length-1,route:finale.route,evidence:objective.result};
}

export function victoryInstruction(index:number,route:number,evidence:string,plan:CampaignPlan,memory:NarrativeMemory) {
  const proof=memory.finale?.proof;
  const site=proof?.areaId && plan.areas.find(a=>a.id===proof.areaId);
  const place=site ? ` The decisive action already happened at ${JSON.stringify(site.name)}. Do not replay it in the epilogue or move its actor to another location.` : "";
  return `Close the story with record_story_checkpoint, index ${index}, resolved, questStatus completed, route ${route}. Begin the outcome with this exact sentence and cite it as text: ${evidence} Use only public evidence. Keep each action with its actor.${place} If people were waiting in the opening, say what they can do now and what still needs doing. Release does not imply transport or reunion. An open route does not prove a journey. Give a separate personal epilogue and quote it as epilogue.`;
}

// A private branch result alone cannot supply a public callback. Require the
// actual checked action, its full authored result and the ending audience.
function branchCoda(plan:CampaignPlan,memory:NarrativeMemory,witnesses:string[],party:Character[]) {
  for(const branch of plan.preparation?.branches ?? []) {
    if(!branch.publicCoda || branch.dispatch) continue;
    const outcome=memory.branchResults?.find(r=>r.subject===branch.subject)?.outcome;
    if(outcome!=="success" && outcome!=="failure") continue;
    const area=plan.areas.find(a=>a.id===branch.areaId);
    const receipts=memory.actions?.filter(a=>a.location===area?.name && a.status===outcome && a.check &&
      a.evidence && a.witnesses?.includes(a.playerId) && witnesses.every(id=>a.witnesses!.includes(id)) &&
      branch.commands.some(c=>command(c)===command(a.intent)));
    if(receipts?.length!==1) continue;
    const [receipt]=receipts;
    const checks=plan.mainStory.milestones.flatMap(m=>m.skillChallenges?.filter(c=>
      (c.areaId ?? m.areaId)===branch.areaId && c.commands?.some(label=>command(label)===command(receipt.intent))) ?? []);
    if(checks.length!==1 || !receipt.evidence!.includes(outcome==="success"?checks[0].success:checks[0].setback) ||
        superseded(memory,receipt.evidence!)) continue;
    const hero=party.find(h=>h.playerId===receipt.playerId);
    const name=hero && characterNarrationName(hero,party);
    const line=outcome==="success" && name && receipt.evidence!.startsWith(`${name} `) &&
      /^\p{Lu}[\p{L} ’'-]*$/u.test(name) && branch.publicCoda.credited ?
      branch.publicCoda.credited.replace("{hero}",name) : branch.publicCoda[outcome];
    const npc=branch.npc!==undefined && plan.npcs[branch.npc];
    if(npc && line.startsWith(npc.name.split(" ")[0]+" ") && /^\p{Lu}[\p{L} ’',;–—-]+[.!]$/u.test(line) &&
        !/\b(?:if|unless|secret|hidden|private|reveal|describe|narrate|players|otherwise)\b/i.test(line)) return line;
  }
}

// A completed act of help can be recalled without inventing repayment.
// Leave ambiguous favors, future obligations and separate audiences to the DM.
function recalledHelp(plan:CampaignPlan,memory:NarrativeMemory,witnesses:string[],party:Character[]) {
  const favors=memory.relationships?.filter(r=>r.facet==="favor") ?? [];
  if(!favors.length) return "";
  if(favors.length!==1) return;
  const [favor]=favors;
  const hero=favor.hero && party.find(h=>h.id===favor.hero && h.playerId && witnesses.includes(h.playerId));
  const recipient=plan.npcs[favor.npc]?.name.split(" ")[0];
  if(!hero || !recipient || party.some(h=>h.name.split(" ")[0]===recipient) ||
      plan.npcs.filter(n=>n.name.split(" ")[0]===recipient).length!==1 ||
      !witnesses.every(id=>favor.witnesses.includes(id)) || superseded(memory,favor.quote) ||
      /\b(?:if|unless|would|will|owe\w*|promise\w*|agree\w*|offer\w*|later|tomorrow|in return)\b|['’]ll\b/i.test(favor.quote)) return;
  const actor=characterNarrationName(hero,party);
  const prefix=`${actor} helps ${recipient} `;
  const sentence=favor.quote.split(/(?<=[.!?])\s+/)[0];
  if(!sentence.startsWith(prefix) || /\b(?:and|but|or|not|never)\b/i.test(sentence) ||
      !/^[\p{L} -]+\.$/u.test(sentence.slice(prefix.length)) ||
      !memory.actions?.some(a=>a.playerId===hero.playerId && a.status==="resolved" && a.evidence===favor.quote &&
        witnesses.every(id=>a.witnesses?.includes(id)) && command(a.intent).startsWith(`help ${command(recipient)} `))) return;
  return `Earlier, ${actor} helped ${recipient} ${sentence.slice(prefix.length)}`;
}

/** Only a public one-shot with a saved proof and a speakable prepared coda
 * can close immediately. Leave instructions and conditional costs to the DM. */
// Both the prepared ending and a live coda must respect later changes to
// locations and custody, including items mentioned by the other route.
function compatibleImage(plan:CampaignPlan,narrative:NarrativeMemory,epilogue:string) {
  if (unverifiedEnding(epilogue) || superseded(narrative,epilogue) ||
      narrative.actions?.some(a=>a.release)) return false;
  if (plan.mainStory.climax?.routes?.some(r=>r.objective?.commands.some(label=>{
    const remote=remoteHandoff(plan,narrative,label);
    return remote && wordsIn(epilogue,remote.item);
  }))) return false;
  return !narrative.relationships?.some(r=>["availability","location"].includes(r.facet) &&
      plan.npcs[r.npc] && wordsIn(epilogue,plan.npcs[r.npc].name.split(" ")[0]));
}

// A separate promise can require live narration without displacing the
// public consequence of the proven choice. Never supply private endings.
export function liveRouteImage(plan:CampaignPlan,memory:NarrativeMemory) {
  const finale=memory.finale;
  if (!finale?.proof || memory.mechanisms?.some(m=>m.outcome==="bypassed" || m.cost) ||
      memory.transports?.length || memory.actions?.some(a=>a.conflict)) return;
  const image=publicAftermath(plan,finale.route);
  if (!image?.later || !compatibleImage(plan,memory,image.text)) return;
  if (plan.mainStory.climax?.requiredBattle?.identities?.some(label=>
      wordsIn(image.text,label.split(",")[0].trim().split(" ")[0]))) return;
  if (memory.relationships?.some(r=>["promise","broken","grievance","trade","fulfilled"].includes(r.facet) &&
      plan.npcs[r.npc] && wordsIn(image.text,plan.npcs[r.npc].name.split(" ")[0]))) return;
  return image.text;
}

// Only an explicitly disposable spare can use the ordinary aftermath.
// A deferred cost, an unwitnessed payment or a changed resource needs live narration.
function bypassReminders(plan:CampaignPlan,memory:NarrativeMemory,witnesses:string[]) {
  const broken=new Set<string>();
  for(const m of memory.mechanisms ?? []) {
    if(m.outcome!=="bypassed" && !m.cost) continue;
    const device=plan.preparation?.puzzles[m.index]?.mechanics;
    const spare=device?.brokenSpare;
    if(!spare || broken.has(spare) || m.outcome!=="bypassed" || !m.cost || m.cost!==device.bypassCost ||
        m.progress!==m.cost || !witnesses.every(id=>m.witnesses?.includes(id)) ||
        !wordsIn(m.cost,`${spare} breaks`) || superseded(memory,m.cost) ||
        !device.moves?.some(move=>move.effect==="bypass" && !move.pendingCommand &&
          move.action===`Break the ${spare}` && move.response===m.cost) ||
        memory.world?.some(f=>wordsIn(f.subject,spare)) || memory.custody?.some(c=>wordsIn(c.item,spare))) return;
    broken.add(spare);
  }
  if(!broken.size) return "";
  const items=Array.from(broken,s=>`the ${s}`);
  const last=items.pop()!;
  return items.length ? `Along the way, ${items.join(", ")} and ${last} were broken.` :
    `Along the way, ${last} was broken.`;
}

export function conversationCoda(plan:CampaignPlan,memory:NarrativeMemory,witnesses:string[]) {
  const coda=plan.prepared?.conversationCoda;
  if(!coda || !witnesses.length || memory.relationships?.some(r=>r.npc===coda.npc &&
      !["knowledge","disclosed","favor","objective"].includes(r.facet))) return;
  const npc=plan.npcs[coda.npc];
  const source=plan.areas.find(a=>a.id===npc?.areaId)?.observations?.find(o=>o.factId===coda.factId && o.kind==="ask");
  if(!npc || !source || superseded(memory,source.finding) || superseded(memory,coda.text)) return;
  if(memory.ledger?.some(e=>e.kind==="discovery" && e.areaId===npc.areaId && e.factId===coda.factId &&
      !superseded(memory,e.quote) && e.witnesses.length)) return coda.text;
}

export function deliveredKeepsake(plan:CampaignPlan,memory:NarrativeMemory,witnesses:string[],required?:string) {
  if(!witnesses.length) return;
  for(const area of plan.areas) for(const {keepsake} of area.observations??[]) {
    if(!keepsake || (required ? keepsake.item!==required : !keepsake.coda)) continue;
    const npc=plan.npcs[keepsake.recipient];
    const items=memory.custody?.filter(c=>c.item===command(keepsake.item));
    const location=plan.areas.find(r=>r.id===npc?.areaId)?.name;
    if(!npc || !location || items?.length!==1 ||
        !localContacts(plan,memory,{areaId:npc.areaId,location,witnesses},npc.name).some(n=>n.index===keepsake.recipient)) continue;
    const [item]=items;
    if(item.mode==="handoff" && item.areaId===npc.areaId && !item.holderId && item.holder===command(npc.name) &&
        witnesses.every(id=>item.witnesses.includes(id)) && !superseded(memory,item.quote) &&
        memory.actions?.some(a=>a.status==="resolved" && a.evidence===item.quote &&
          a.location===location && witnesses.every(id=>a.witnesses?.includes(id))))
      return keepsake;
  }
}

export function keepsakeCoda(plan:CampaignPlan,memory:NarrativeMemory,witnesses:string[]) {
  const coda=deliveredKeepsake(plan,memory,witnesses)?.coda;
  if(coda && !superseded(memory,coda)) return coda;
}

export function preparedEnding(play:CampaignPlay, progress:CampaignProgress, stages:(StoryStage|null)[],
  won:boolean, witnesses:string[],party:Character[]=[]) {
  const {plan,narrative} = play;
  const finale = narrative?.finale;
  if (!won || plan?.length !== "one-off" || !plan.mainStory.climax?.requiredBattle || !narrative || !finale?.proof ||
      progress.currentAreaId !== climaxArea(plan) || progress.quests[0]?.status !== "active" ||
      party.some(h=>h.playerId && witnesses.includes(h.playerId) && heroStatus(h)==="dying") ||
      stages.length !== plan.mainStory.milestones.length || stages.at(-1) !== "climax" ||
      play.session.partyScenes?.length || !witnesses.length ||
      narrative.transports?.length ||
      narrative.actions?.some(a => a.conflict || openAction(a)) ||
      witnessedTerms(narrative,witnesses) ||
      narrative.commitments?.some(c=>c.phase==="accepted" || c.phase==="dispatched") ||
       narrative.relationships?.some(r=>["promise","grievance","trade","broken","fulfilled"].includes(r.facet))) return;
  const help=recalledHelp(plan,narrative,witnesses,party);
  const losses=bypassReminders(plan,narrative,witnesses);
  if(help===undefined || losses===undefined) return;
  const source = narrative.actions?.find(a => a.actionId === finale.proof!.actionId);
  const objective = plan.mainStory.climax.routes?.[finale.route]?.objective;
  const ending=publicAftermath(plan,finale.route);
  const battle=plan.encounters[plan.mainStory.climax.encounterIndex];
  const bonus=battle && teamBonus(battle,witnesses.length);
  const receipt=bonus?.publicCoda && narrative.ledger?.find(e=>e.kind==="combat" &&
    e.areaId===battle.areaId && e.subject===bonus.goal);
  const celebration=receipt && receipt.quote===bonus?.earnedQuote &&
    witnesses.every(id=>receipt.witnesses.includes(id)) ? bonus.publicCoda : undefined;
  if((help || losses) && !ending?.later) return;
  const mission=battle?.prep?.mission;
  const records=mission && narrative.ledger?.filter(e=>e.kind==="combat" && e.areaId===battle.areaId &&
    e.subject===mission.goal);
  const grade=mission && records?.length===1 && witnesses.every(id=>records[0].witnesses.includes(id)) ?
    (["saved","partial","lost"] as const).find(key=>missionReceipt(mission.goal,key)===records[0].quote) : undefined;
  const outcome=mission && grade && mission[grade];
  const helpers=mission && grade && grade!=="lost" ? party.filter(h=>h.playerId && witnesses.includes(h.playerId) &&
    party.filter(other=>other.name===h.name).length===1 && narrative.ledger?.some(e=>e.kind==="combat" &&
      e.areaId===battle.areaId && mission.actions.includes(e.subject) && e.quote===`${h.name} helped with the rescue.` &&
      witnesses.every(id=>e.witnesses.includes(id)))).map(h=>characterNarrationName(h,party)) : [];
  const credit=helpers.length ? `Three cheers for ${new Intl.ListFormat("en").format(helpers)} for helping with the rescue!` : "";
  const contributions=[help,losses,branchCoda(plan,narrative,witnesses,party)].filter(Boolean).join(" ");
  const rescue=[outcome,credit,celebration].filter(Boolean).join(" ");
  const callback=ending?.later && [contributions,rescue].filter(Boolean).join(" ");
  const routeText=callback && ending?.later ? ending.text.replace(ending.later,`${callback} ${ending.later}`) : ending?.text;
  const echoes=[conversationCoda(plan,narrative,witnesses),explorationCoda(plan,progress,witnesses,party),
    plan.mainStory.climax.routes?.[finale.route]?.requiresHandoff ? undefined : keepsakeCoda(plan,narrative,witnesses)];
  const scene=ending?.later && preparedClosingScene(plan,finale.route,play.session.storyDetail==="concise");
  const epilogue=routeText && (scene ? [scene[0],contributions,rescue,...echoes,scene[1]] : [routeText,...echoes])
    .filter(Boolean).join("\n\n");
  if (!objective || !epilogue || !source?.witnesses?.includes(source.playerId) ||
      source.location !== plan.areas.find(a => a.id === progress.currentAreaId)?.name ||
      !witnesses.every(id => source.witnesses!.includes(id)) ||
      !compatibleImage(plan,narrative,epilogue) || endingError(play,progress,stages,"completed",finale.route,objective.result,won)) return;
  // A victory can still cost a life. Only the current public party sheet
  // can distinguish death from a knockdown or a subsequent revival.
  const fallen=party.filter(h=>h.playerId && witnesses.includes(h.playerId) && heroStatus(h)==="dead")
    .map(h=>characterNarrationName(h,party));
  const names=fallen.length>1 ? `${fallen.slice(0,-1).join(", ")} and ${fallen.at(-1)}` : fallen[0];
  const remembrance=names ? `There is a quiet moment for ${names}, who died and will be missed.` : "";
  const recovering=party.filter(h=>h.playerId && witnesses.includes(h.playerId) && heroStatus(h)==="stable")
    .map(h=>`${characterNarrationName(h,party)} is breathing steadily and still needs care.`);
  return {index:stages.length-1,route:finale.route,evidence:objective.result,
    epilogue:[remembrance,recovering.join(" "),epilogue].filter(Boolean).join("\n\n")};
}

function wordsIn(text:string,name:string) {
  return ` ${command(text)} `.includes(` ${command(name)} `);
}

/** Every entry point, including a correction to a failed journal, uses the same gate. */
export function endingError(play: CampaignPlay, progress: CampaignProgress, stages: (StoryStage | null)[],
  status: string | undefined, route: number | undefined, evidence: string | undefined, won: boolean,
  authority?: { host?: string; defeat?: boolean; confirmed?: string; staged?:SkillCheckRound; outcomes?:StoryUpdate["outcomes"] }) {
  if (!play.plan || stages.slice(0, -1).some((stage) => stage !== "resolved")) return "Resolve earlier acts before closing the story.";
  const finaleId=status==="completed" ? play.narrative?.finale?.proof?.actionId : undefined;
  if (play.plan.length==="one-off" && authority?.staged?.actions.some((a,i)=>
      a.actionId!==finaleId &&
      !play.narrative?.actions?.some(r=>r.actionId===a.actionId && r.playerId===a.playerId && !openAction(r)) &&
      !authority.outcomes?.some(o=>o.action===i && ["success","failure","resolved","blocked","denied","abandoned"].includes(o.status))))
    return "Resolve all submitted actions before the ending.";
  if (play.plan.length==="one-off" && play.narrative?.actions?.some(a=>openAction(a) &&
      !(a.actionId===finaleId && authority?.staged?.actions.some(s=>
        s.actionId===a.actionId && s.playerId===a.playerId))))
    return "Finish the outstanding actions or let their owners withdraw them before closing the adventure.";
  if (status !== "completed") {
    if (!status || !["abandoned","partial","failed"].includes(status)) return "Specify the final quest status.";
    if (authority?.confirmed === status) return null;
    const host = authority?.host?.trim().replace(/[.!]$/, "");
    const directed = host && !/[?;"“”]|\b(?:if|unless|not|never|might|would|could|pretend|discuss)\b/i.test(host) &&
      (status === "abandoned" ? /^(?:abandon|give up|leave) (?:the |this )?(?:quest|adventure|mission|campaign)$/i.test(host)
        : status === "partial" ? /^end (?:the )?(?:quest|campaign) with partial success$/i.test(host)
        : status === "failed" && /^end (?:the )?(?:quest|campaign) in failure$/i.test(host));
    if (!directed && !(status === "failed" && authority?.defeat)) return "A loss, partial result or abandonment needs a confirmed host decision or recorded defeat.";
    return evidence && meaningfulOutcome(evidence) ? null : "Quote the observable consequence of this ending.";
  }
  const climax = play.plan.mainStory.climax;
  if (play.plan.length === "one-off" && climax?.requiredBattle && !won) return "The required final battle has not been won.";
  if (climax?.routes) {
    const selected = route === undefined ? undefined : climax.routes[route];
    if (!selected || !availableRoutes(play.plan, play.narrative, stages, progress,play.narrative?.finale?.proof?.witnesses)?.includes(selected))
      return "Choose an eligible route by original index. Resolve its requirements first.";
    if (!evidence || !meaningfulOutcome(evidence) || /\b(?:fails?|failed|trapped|not|never|cannot|unable|remains? (?:closed|shut|locked))\b/i.test(evidence)) return "Quote the observable result of the chosen route.";
    if (selected.objective) {
      const restrained=pendingRelease(play.plan,play.narrative);
      if (restrained) return `The ${restrained} still needs a witnessed release. Keep the control result and ask what the party does.`;
      const proof = play.narrative?.finale?.proof;
      if (!proof && play.plan.length==="one-off" && !objectiveCommand(authority?.host ?? "",selected.objective) &&
          !(campaignConclusion(play)==="partial" && progress.storyCheckpoints?.some(c=>c.stage==="resolved" && c.partial && c.index===stages.length-1)))
        return "The chosen approach requires a recorded action and result.";
      if (proof) {
        const records = play.narrative?.actions?.filter(a => a.actionId === proof.actionId);
        const record = records?.length === 1 ? records[0] : undefined;
        const staged = authority?.staged?.actions.find(a => a.actionId === proof.actionId);
        if (proof.areaId && (proof.areaId !== climaxArea(play.plan) || !proof.witnesses?.includes(proof.playerId) ||
            (staged ? progress.currentAreaId !== proof.areaId :
              record?.location !== play.plan.areas.find(a => a.id === proof.areaId)?.name ||
              !proof.witnesses.every(id => record?.witnesses?.includes(id)))))
          return "The final operation must match its original location and audience.";
        const source = staged ? staged.playerId === proof.playerId && staged.text === proof.intent :
          record?.playerId === proof.playerId && record.intent === proof.intent && record.evidence === proof.quote &&
          ["resolved","success"].includes(record.status);
        if (!source || proof.revision > progress.revision || !causalResult(proof.intent,proof.quote,selected.objective,proof.actor))
          return "The recorded objective does not match its originating action and result.";
      }
      if (play.narrative?.finale?.route !== route || play.narrative?.finale?.condition !== selected.objective.condition ||
          !witnessedResult(evidence, selected.objective.result)) return "Resolve the chosen approach in play first, then quote its exact recorded result.";
      return null;
    }
    const words = (line: string) => keyOf(line).match(/[\p{L}\p{N}]{4,}/gu)?.filter((word) =>
      !/^(?:from|into|their|that|this|with|then|they|have|will|your|them|through|party|heroes|instead|after)$/.test(word)) ?? [];
    const anchors = words(`${selected.approach} ${selected.consequence}`);
    if (anchors.length && !words(evidence).some((word) => anchors.includes(word)))
      return "Quote a result naming a concrete part of the chosen approach or consequence.";
  }
  return null;
}

export function meaningfulOutcome(quote: string, names: string[] = []) {
  const words = keyOf(quote).match(/[\p{L}\p{N}]+(?:[’'-][\p{L}\p{N}]+)*/gu) ?? [];
  const actors = new Set(names.flatMap((name) => keyOf(name).split(" ")));
  return words.length >= 2 && words.some((word) => !actors.has(word) &&
    !/^(?:and|or|with|beside|the|a|an|to|you|they|is|are|was|were|he|she|it|near|next|at|by|for)$/.test(word));
}

// Only an explicit joint departure establishes travel. A vehicle's owner,
// an offer of passage and a later trip are not evidence of a passenger.
function departureTrip(change:string) {
  return change.match(/^([\p{L}’'-]+(?: [\p{L}’'-]+)?) (?:ferries|guides|escorts|leads|takes) the party (?:to|into) (?:the )?([\p{L} -]+?)(?: and (?:ties|moors|docks) the boat at (?:the )?[\p{L} -]+)?[.!]$/iu) ??
    change.match(/^([\p{L}’'-]+(?: [\p{L}’'-]+)?) (?:travels|walks|rides|crosses|carries the [\p{L} -]+?) (?:to|into) (?:the )?([\p{L} -]+?) with the party[.!]$/iu);
}

const qualifiedJourney=/\b(?:if|unless|before|after|instead|or|until|once|later|first|provided|only|pretends?|imagines?|refuses?|declines?|stay|wait|won['’]t|will not|changed my mind|can['’]t come)\b/i;

// Separate the proposed journey from its social purpose. Meeting someone
// at the other end does not imply their presence, movement or assent.
function sharedCrossing(intent:string) {
  const ask=intent.trim().match(/^ask ([\p{L}’-]+) to ([\p{L} ’'-]+?)[.!]?$/iu);
  if (!ask) return;
  const trip=command(ask[2]).replace(/ to (?:meet|speak (?:with|to)) [\p{L}-]+(?: and (?:families|crew|workers|delegates))?$/u,"");
  const crossing=trip.match(/^(?:accompany (?:us|you|party) across|(?:cross|come across|go across) with (?:us|party))(?: now)?(?: to ([\p{L} -]+))?$/u);
  if (crossing) return {name:ask[1],place:crossing[1]};
}

// Bind a single invitation before asking the DM about consent. An implicit
// crossing must have one physical destination, even counting blocked exits.
export function journeyOffer(plan:CampaignPlan,memory:NarrativeMemory,from:string,actor:string,intent:string,witnesses:string[]) {
  if (plan.length!=="one-off" || !actor || !witnesses.length || qualifiedJourney.test(intent)) return;
  for (const row of memory.transports ?? []) {
    const {npc,preparationId,to}=row;
    if (!readyGroups(memory,from,npc,witnesses).includes(row)) continue;
    const leg=companionLeg(plan,memory,from,npc,to,witnesses);
    if (!leg || command(leg.person)===command(actor) ||
        intent!==groupInvitation(leg.person,leg.destination,row)) continue;
    const {person,destination}=leg;
    const quote=`${actor} asks ${intent.slice(4)}. ${person} says, “I will guide you all.”`;
    if (quote.length<=400 && !superseded(memory,quote))
      return {trip:{npc,from,to,actor,preparationId},person,destination,quote,unarmed:false,legacy:false};
  }
  const request=intent.trim().match(/^ask ([\p{L}’-]+) to (?:accompany (?:us|the party) to|(?:come|travel|leave|depart) with (?:us|you|the party) (?:to|for)) (?:the )?([\p{L} -]+?)(, unarmed)?(?:,? (?:and|to) speak to [\p{L} -]+)?[.!]?$/iu);
  const arrange=intent.trim().match(/^arrange for ([\p{L}’-]+) to (?:depart|travel|come) with (?:us|the party)(?: on the (?:ferry|boat|wagon|cart))? to (?:the )?([\p{L} -]+?)[.!]?$/iu);
  const cross=sharedCrossing(intent);
  const walk=intent.trim().match(/^ask ([\p{L}’-]+) to walk with (?:us|you|the party) to (?:the )?([\p{L} -]+?)(?: to speak with [\p{L}’-]+)?[.!]?$/iu);
  const name=request?.[1] ?? arrange?.[1] ?? cross?.name ?? walk?.[1];
  if (!name) return;
  const place=request?.[2] ?? arrange?.[2] ?? cross?.place ?? walk?.[2];
  const npc=plan.npcs.findIndex(n=>command(n.name.split(" ")[0])===command(name));
  const places=plan.areas.filter(a=>place ? command(a.name)===command(place) ||
    !!walk && /^[\p{L}-]+$/u.test(place) && command(a.name).endsWith(` ${command(place)}`) :
    plan.routes.some(r=>r.from===from && r.to===a.id || r.to===from && r.from===a.id));
  if (places.length!==1) return;
  const leg=companionLeg(plan,memory,from,npc,places[0].id,witnesses);
  if (!leg || command(actor)===command(name)) return;
  const {person,destination,to}=leg;
  const unarmed=!!request?.[3];
  const quote=`${actor} asks ${person} to accompany the party to ${destination}. ${person} says, “I will come${unarmed ? " unarmed" : ""} with you.”`;
  if (quote.length>400 || qualifiedJourney.test(quote) || superseded(memory,quote)) return;
  return {trip:{npc,from,to,actor},person,destination,quote,unarmed,legacy:!!request};
}

// Physical eligibility is independent of both the model's interpretation
// and the wording of an invitation. Recheck it when consuming consent.
function companionLeg(plan:CampaignPlan,memory:NarrativeMemory,from:string,npc:number,to:string,witnesses:string[]) {
  const candidate=plan.npcs[npc],destination=plan.areas.find(a=>a.id===to)?.name;
  if (!candidate || !destination || !witnesses.length || plan.length!=="one-off" ||
      /\b(?:hidden|missing|absent|opposing|dead|disguised)\b/i.test(candidate.role)) return;
  const person=candidate.name.split(" ")[0],name=command(person);
  if (!name || plan.npcs.filter(n=>command(n.name.split(" ")[0])===name).length!==1) return;
  const presence=npcPresence(plan,memory,npc);
  if (from===to || presence.areaId!==from || !presence.available || !presence.witnessedBy(witnesses) ||
      !plan.routes.some(r=>r.from===from && r.to===to || r.from===to && r.to===from) ||
      memory.world?.some(f=>wordsIn(f.subject,person) && /\b(?:location|availability)\b/i.test(f.subject)) ||
      memory.custody?.some(c=>[name,command(candidate.name)].includes(command(c.holder))) ||
      plan.preparation?.developments?.some((d,i)=>d.npc===npc &&
        !memory.developments?.some(e=>e.index===i && e.shown))) return;
  return {npc,from,to,person,destination};
}

// A model may propose only journeys the whole table already knows about.
// A proposed leg is never an agreement or permission to travel.
export function journeyOptions(plan:CampaignPlan,memory:NarrativeMemory|undefined,from:string,party:Character[],settled:Set<number>) {
  const seats=party.flatMap(h=>h.playerId ? [h.playerId] : []);
  if (!memory || !seats.length || plan.length!=="one-off" || travelParty(party).error) return [];
  const shared=(ids:string[])=>seats.every(id=>ids.includes(id));
  const exits=plan.areas.filter(a=>a.id!==from &&
    plan.routes.some(r=>r.from===from && r.to===a.id || r.to===from && r.from===a.id) &&
    plan.areas.filter(b=>command(b.name)===command(a.name)).length===1 &&
    memory.scenes.some(s=>s.location===a.name && shared(s.witnesses)) &&
    !travelObstacle(plan,from,a.id,memory,settled));
  return plan.npcs.flatMap((_,npc)=>{
    if (!memory.relationships?.some(r=>r.npc===npc && shared(r.witnesses) && !superseded(memory,r.quote))) return [];
    return exits.flatMap(({id})=>{
      const leg=companionLeg(plan,memory,from,npc,id,seats);
      if (!leg || party.some(h=>command(h.name.split(" ")[0])===command(leg.person))) return [];
      return [undefined,...readyGroups(memory,from,npc,seats).filter(t=>t.to===id)].flatMap(group=>{
        const request=group ? groupInvitation(leg.person,leg.destination,group) : invitationRequest(leg);
        return request.length<=160 && !qualifiedJourney.test(request) ?
          [{...leg,request,preparationId:group?.preparationId,passengers:group?.group,vehicle:group?.vehicle}] : [];
      });
    });
  });
}

export function proposedTripText(actor:string,leg:{person:string;destination:string;passengers?:string}) {
  return `${actor} pauses. No journey with ${leg.person}${leg.passengers ? ` and the ${leg.passengers}` : ""} to ${leg.destination} has been agreed.`;
}

// The clarification replaces one owner's unstarted request. Always require
// an explicit canonical invitation; "yes" and travel alone do not suffice.
export function resumeInvitation(plan:CampaignPlan,memory:NarrativeMemory,from:string,party:Character[],
  witnesses:string[],a:SkillCheckRound["actions"][number]) {
  if (a.plannedCheck || !a.actionId || !witnesses.includes(a.playerId) ||
      !party.every(h=>!h.playerId || witnesses.includes(h.playerId))) return;
  const pending=memory.actions?.filter(m=>m.proposedJourney?.from===from && m.playerId===a.playerId &&
    m.status==="deferred" && !m.check && !m.conflict && !m.pendingCommand && !m.steps?.some(s=>s.done) &&
    m.witnesses?.length===witnesses.length && witnesses.every(id=>m.witnesses!.includes(id)));
  if (!pending?.length) return;
  const matches=pending.filter(m=>{
    const {npc,to,preparationId}=m.proposedJourney!;
    const leg=companionLeg(plan,memory,from,npc,to,witnesses);
    if (preparationId) {
      const group=readyGroups(memory,from,npc,witnesses).find(t=>t.to===to && t.preparationId===preparationId);
      return leg && group && a.text===groupInvitation(leg.person,leg.destination,group);
    }
    return leg && a.text===invitationRequest(leg);
  });
  if (matches.length===1) a.actionId=matches[0].actionId;
}

function invitationRequest(leg:{person:string;destination:string}) {
  return `Ask ${leg.person} to accompany the party to ${leg.destination}`;
}

/** Consent authorizes just the next leg. No travel, delivery or conversation
 * at the destination has happened yet. */
function agreedJourney(plan:CampaignPlan,memory:NarrativeMemory,from:string,actor:string,intent:string,quote:string,witnesses:string[]) {
  const offer=journeyOffer(plan,memory,from,actor,intent,witnesses);
  if (!offer || qualifiedJourney.test(quote) || superseded(memory,quote)) return;
  if (quote===offer.quote) return offer.trip;
  // Existing saves can contain an older, freely narrated acceptance.
  if (!offer.legacy) return;
  const {person:name,destination:place,unarmed}=offer;
  const [asked,...rest]=quote.split(/(?<=[.!?])\s+/);
  const target=command(asked).replace(/(?:leave|depart|travel|come) with (?:party|us) (?:for|to) /,"accompany party to ")
    .replace("accompany us to ","accompany party to ");
  if (target!==`${command(actor)} asks ${command(name)} to accompany party to ${command(place)}`) return;
  const answer=rest.join(" ").match(/^([^“”"]+?) [“"]([^“”"]+)[”"](?: The journey(?: and conversation)? (?:remains?|is) ahead\.)?$/u);
  if (!answer || !new RegExp(`\\b${name} (?:[\\p{L} ’'-]+ and )?(?:says|answers|replies)[,:]$`,"iu").test(answer[1])) return;
  const assent=answer[2].match(/(?:^|[.!] )I(?:['’]ll| will) (?:come|travel|go)( unarmed)?(?: with (?:you|the party))?(?: and (?:tell|speak to) [\p{L} ’'-]+)?(?:, but I can['’]t say [\p{L} ’'-]+)?[.!]$/iu);
  if (!assent || unarmed && !assent[1]) return;
  return offer.trip;
}

export function pendingJourney(plan:CampaignPlan,memory:NarrativeMemory|undefined,from:string,witnesses:string[]) {
  const invitations=memory?.actions?.filter(a=>a.nextJourney) ?? [];
  if (!memory || invitations.length!==1) return;
  const [a]=invitations;
  const trip=a.nextJourney!;
  if (trip.from!==from || !a.evidence || !["resolved","success","partial"].includes(a.status) ||
      !witnesses.includes(a.playerId) || witnesses.length!==a.witnesses?.length ||
      !witnesses.every(id=>a.witnesses!.includes(id)) || a.location!==plan.areas.find(p=>p.id===from)?.name) return;
  const agreement=agreedJourney(plan,memory,from,trip.actor,a.intent,a.evidence,witnesses);
  if (agreement?.npc===trip.npc && agreement.to===trip.to &&
      ("preparationId" in agreement ? agreement.preparationId : undefined)===trip.preparationId) return agreement;
}

// A freed, unnamed companion can be ready for one leg. Keep the original
// release intact, and require separate evidence of current location and
// willingness. Named people use the invitation and consent path instead.
function escortLeg(plan:CampaignPlan,memory:NarrativeMemory,from:string,actor:string,intent:string,quote:string,seats:string[]) {
  const request=intent.trim().match(/^arrange for the ([\p{L} -]{2,50}) to follow (?:us|the party) (?:to|along) ([\p{L} -]+)[.!]?$/iu);
  if (!request || plan.length!=="one-off" || !seats.length || qualifiedJourney.test(intent) ||
      /[“”"?]|\b(?:not|never|cannot|fails?|might|could|but|refuses?|unable|unless|instead|if|later|unwilling|stays?|remains? behind)\b/i.test(quote) ||
      nonEvent(quote) || !quote.startsWith(actor+" ") || superseded(memory,quote)) return;
  const target=request[1].toLowerCase();
  const shared=(ids?:string[])=>seats.every(id=>ids?.includes(id));
  const origin=plan.areas.find(a=>a.id===from);
  const exits=plan.areas.filter(a=>command(a.name)===command(request[2]));
  if (!origin || exits.length!==1 || exits[0].id===from || /\b(?:and|or|another|other)\b/i.test(target) ||
      !plan.routes.some(r=>r.from===from && r.to===exits[0].id || r.to===from && r.from===exits[0].id) ||
      !memory.scenes.some(s=>s.location===exits[0].name && shared(s.witnesses)) ||
      plan.npcs.some(n=>wordsIn(target,n.name.split(" ")[0]))) return;
  const lead=command(quote.slice(actor.length+1).split(/[;,.!]/)[0]);
  const destination=command(exits[0].name);
  const prepared=lead===`gets ${command(target)} ready to follow party toward ${destination}`;
  const coaxed=["along","to"].some(prep=>lead===`coaxes ${command(target)} to follow ${prep} ${destination}`) &&
    /\bready to (?:accompany|follow) the party(?: when they set out)?[.!]$/i.test(quote);
  const beside=command(quote.slice(actor.length+1).split(/[.!]/)[0])===
    `has ${command(target)} beside ${command(origin.name)} ready to follow toward ${destination}`;
  if (!prepared && !coaxed && !beside) return;
  const releases=memory.actions?.filter(a=>a.release?.target===target);
  const freed=releases?.[0];
  if (releases?.length!==1 || !freed?.release || !shared(freed.witnesses) || !freed.evidence ||
      !["resolved","success"].includes(freed.status) || superseded(memory,freed.evidence) ||
      releaseTarget(freed.intent,freed.evidence,freed.release.actor,plan.areas.find(a=>a.id===freed.release!.areaId)?.description)!==target) return;
  const positions=memory.world?.filter(w=>command(w.subject)===`${command(target)} location`) ?? [];
  const position=positions[0];
  if (positions.length>1 || !position && freed.release.areaId!==from) return;
  if (position && (!shared(position.witnesses) || superseded(memory,position.quote) ||
      position.quote!==`The ${target} follows the party to ${origin.name}.` &&
      !memory.actions?.some(a=>a.evidence===position.quote && shared(a.witnesses) && ["resolved","success"].includes(a.status) &&
        command(a.intent).startsWith(`guide ${command(target)} `) && command(a.intent).endsWith(` to ${command(origin.name)}`) &&
        !nonEvent(position.quote) && !thwarted(position.quote) && !/\b(?:toward|ahead|still|before|partway)\b/i.test(position.quote)))) return;
  return {from,to:exits[0].id,target,actor,releaseId:freed.actionId,version:position ? position.version ?? 1 : 0};
}

function expireJourneys(memory:NarrativeMemory) {
  for (const a of memory.actions ?? []) {
    delete a.nextJourney;
    delete a.nextEscort;
  }
}

/** Call only for a successful whole-party travel command. The returned
 * sentences are part of its public log, before any arrival recap. */
export function witnessTravel(play:CampaignPlay,before:CampaignProgress,witnesses:string[]) {
  const {plan,progress}=play;
  const from=before.currentAreaId,to=progress?.currentAreaId;
  if (plan?.length!=="one-off" || !progress || !from || !to || from===to || !witnesses.length ||
      play.session.status!=="active" || play.session.partyScenes?.length ||
      !progress.travelledPaths.some(r=>r.from===from && r.to===to || r.to===from && r.from===to) ||
      !plan.routes.some(r=>r.from===from && r.to===to || r.to===from && r.from===to)) return [];
  const memory=play.narrative??=emptyMemory();
  const settled=settledPuzzles(memory,before);
  const lines:string[]=[];
  const trip=pendingJourney(plan,memory,from,witnesses);
  // Record the last observed endpoint of an explicit crossing. This says
  // nothing about ownership, passengers, mooring or a future return trip.
  const edges=plan.routes.filter(r=>r.from===from && r.to===to || r.to===from && r.from===to);
  if(edges.length===1 && edges[0].publicArrival && edges[0].to===to && !before.visitedAreaIds.includes(to))
    lines.push(edges[0].description);
  const crossing=edges.length===1 && edges[0].description.match(/^A (?:two-way )?(ferry|boat|raft|barge|canoe|gondola) crossing takes (?:about )?(?:\d+|[\p{L}-]+) minutes?[.!]?$/iu);
  const destination=plan.areas.find(a=>a.id===to);
  if (crossing && destination && !trip) {
    const vehicle=crossing[1].toLowerCase();
    const quote=`The ${vehicle} carrying the party reaches ${destination.name}.`;
    currentFact(memory,`last party crossing by ${vehicle}`,quote,witnesses);
    lines.push(quote);
  }
  const escorts=memory.actions?.filter(a=>a.nextEscort) ?? [];
  const ready=escorts[0],leg=ready?.nextEscort;
  if (!trip && escorts.length===1 && leg?.from===from && leg.to===to && ready.evidence &&
      ready.location===plan.areas.find(a=>a.id===from)?.name && ["resolved","success","partial"].includes(ready.status) &&
      witnesses.includes(ready.playerId) && witnesses.length===ready.witnesses?.length &&
      witnesses.every(id=>ready.witnesses!.includes(id))) {
    const checked=escortLeg(plan,memory,from,leg.actor,ready.intent,ready.evidence,witnesses);
    if (checked?.to===to && checked.releaseId===leg.releaseId && checked.version===leg.version && checked.target===leg.target) {
      const quote=`The ${leg.target} follows the party to ${destination!.name}.`;
      currentFact(memory,`${leg.target} location`,quote,witnesses);
      if (ready.status==="partial" && !ready.steps?.length && !ready.check && !ready.conflict) ready.status="resolved";
      lines.push(quote);
    }
  }
  expireJourneys(memory);
  if (trip?.to===to) {
    const npc=trip.npc;
    const quote=`${plan.npcs[npc].name.split(" ")[0]} travels with the party to ${plan.areas.find(p=>p.id===to)!.name}.`;
    memory.relationships=[{npc,facet:"location",areaId:to,quote,witnesses},
      ...(memory.relationships ?? []).filter(r=>r.npc!==npc || r.facet!=="location")];
    lines.push(quote);
    const manifest="preparationId" in trip && readyGroups(memory,from,npc,witnesses)
      .find(t=>t.to===to && t.preparationId===trip.preparationId);
    if (manifest) {
      manifest.areaId=to;
      manifest.status="arrived";
      manifest.quote=`The ${manifest.group} arrive at ${plan.areas.find(p=>p.id===to)!.name}${manifest.vehicle ? ` by ${manifest.vehicle}` : ""}.`;
      currentFact(memory,`${manifest.group} location`,manifest.quote,witnesses);
      lines.push(manifest.quote);
    }
  }
  for (const [index,event] of (plan.preparation?.developments ?? []).entries()) {
    const {npc,change,subject}=event;
    if (event.trigger!=="departure" || event.areaId!==from || npc===undefined ||
        memory.developments?.some(d=>d.index===index) || superseded(memory,change) ||
        event.preventedByPuzzle!==undefined && settled.has(event.preventedByPuzzle)) continue;
    const trip=departureTrip(change);
    if (!trip || /\b(?:if|unless|before|after|later|instead|without|once|when|or|until)\b/i.test(change)) continue;
    const name=command(trip[1]), destination=command(trip[2]);
    const people=plan.npcs.filter(n=>command(n.name)===name || command(n.name).startsWith(`${name} `));
    const places=plan.areas.filter(a=>command(a.name)===destination || command(a.name).startsWith(`${destination} `) ||
      command(a.name).endsWith(` ${destination}`));
    if (!destination || people.length!==1 || people[0]!==plan.npcs[npc] || places.length!==1 || places[0].id!==to ||
        people[0].areaId!==from || memory.relationships?.some(r=>r.npc===npc && (r.facet==="location" || r.facet==="availability")) ||
        memory.developments?.some(d=>plan.preparation?.developments?.[d.index]?.npc===npc) ||
        memory.world?.some(f=>keyOf(f.subject)===keyOf(subject) || command(f.subject).startsWith(`${name} `) && /\b(?:location|availability)\b/i.test(f.subject)) ||
        memory.custody?.some(c=>` ${command(change)} `.includes(` ${command(c.item)} `))) continue;
    (memory.developments??=[]).push({index,minute:progress.elapsedMinutes+(progress.activityMinutes??0),shown:true});
    currentFact(memory,subject,change,witnesses);
    (memory.relationships??=[]).unshift({npc,facet:"location",areaId:to,quote:change,witnesses});
    lines.push(change);
  }
  return lines;
}

// Older plans sometimes name a specific cause without an outcome tag. Only
// disambiguate when the whole causal phrase occurs in exactly one result.
function legacyCause(plan:CampaignPlan,index:number,change:string) {
  const cause=change.match(/\b(?:after|upon|because of) (?:hearing |seeing )?(?:a |an |the )?([\p{L} -]+)[.!]$/iu)?.[1];
  const mechanics=plan.preparation?.puzzles[index]?.mechanics;
  if (!cause || !mechanics || cause.trim().split(/\s+/).length<2) return;
  const matches=(line:string)=>` ${command(line)} `.includes(` ${command(cause)} `);
  const bypass=matches(mechanics.bypassCost);
  const solve=mechanics.moves?.some(m=>m.effect==="advance" && matches(m.response)) ?? false;
  if (solve!==bypass) return solve ? "solved" : "bypassed";
}

/** Run inside the save transaction. A prompt, roll or chat message never ticks a clock. */
export function advanceDevelopments(play: CampaignPlay, before?: CampaignProgress) {
  const events = play.plan?.preparation?.developments;
  if (!play.plan || !before || !play.progress || play.session.status !== "active" || campaignConclusion(play)) return;
  const progress = play.progress;
  const minute = progress.elapsedMinutes + (progress.activityMinutes ?? 0);
  const moved = before.currentAreaId !== progress.currentAreaId;
  if (moved && play.narrative) {
    delete play.narrative.openingWitnesses;
    expireJourneys(play.narrative);
  }
  if (moved && play.plan.length==="one-off" && before.currentAreaId && progress.currentAreaId &&
      !play.session.partyScenes?.length && progress.travelledPaths.some(p=>
        p.from===before.currentAreaId && p.to===progress.currentAreaId || p.to===before.currentAreaId && p.from===progress.currentAreaId))
    recordDetour(play.plan,play.narrative??=emptyMemory(),before.currentAreaId,progress.currentAreaId,settledPuzzles(play.narrative,before));
  if (play.plan.preparation?.branches?.length && before.currentAreaId)
    branchEffects(play.plan, play.narrative ??= emptyMemory(), { areaId: before.currentAreaId, location: before.currentAreaId, witnesses: [] },
      undefined, undefined, { minute, departed: moved });
  if (moved && progress.currentAreaId && play.narrative?.commitments?.some(c => c.phase === "dispatched"))
    branchEffects(play.plan, play.narrative, { areaId: progress.currentAreaId, location: progress.currentAreaId, witnesses: [] },
      undefined, undefined, { minute, departed: false });
  if (play.narrative) applyFollowUps(play.plan, play.narrative, progress.currentAreaId);
  if (!events?.length) return;
  const puzzles = settledPuzzles(play.narrative, progress);
  const plan=play.plan;
  events.forEach(({ trigger, areaId, minutes, puzzle, puzzleOutcome, preventedByPuzzle, subject, change }, index) => {
    // A joint trip cannot also happen offstage, e.g. on a different exit.
    if (play.plan?.length==="one-off" && trigger==="departure" && events[index].npc!==undefined && departureTrip(change)) return;
    if (play.narrative?.developments?.some((event) => event.index === index) ||
        (preventedByPuzzle !== undefined && puzzles.has(preventedByPuzzle))) return;
    const due = trigger === "elapsed" ? minutes !== undefined && minute >= minutes && before.elapsedMinutes + (before.activityMinutes ?? 0) < minutes
      : trigger === "departure" ? moved && before.currentAreaId === areaId
      : trigger === "return" ? moved && progress.currentAreaId === areaId && before.visitedAreaIds.includes(areaId)
      : puzzle !== undefined && puzzles.has(puzzle);
    if (!due) return;
    if (trigger==="puzzle" && puzzle!==undefined) {
      const required=puzzleOutcome ?? legacyCause(plan,puzzle,change);
      if (required && required!=="either") {
        const outcomes=[...play.narrative?.mechanisms ?? [],...play.narrative?.puzzles ?? []]
          .filter(p=>p.index===puzzle && p.outcome);
        if (!outcomes.length || outcomes.some(p=>p.outcome!==required)) return;
      }
    }
    const memory = play.narrative ??= emptyMemory();
    (memory.developments ??= []).push({ index, minute, shown: false });
    currentFact(memory, subject, change, []);
    const npc = events[index].npc;
    if (npc !== undefined) memory.relationships = [{ npc, facet: "objective" as const, quote: change, witnesses: [] },
      ...(memory.relationships ?? []).filter((entry) => entry.npc !== npc || entry.facet !== "objective")];
  });
}

type Action = NonNullable<NarrativeMemory["actions"]>[number];
// A continuation such as "keep pulling" cannot carry consent across a
// different selection. Ignore purely narrative changes and audience ordering.
export function controlSnapshot(memory:NarrativeMemory) {
  const states=(memory.mechanisms ?? []).filter(m=>!m.outcome)
    .map(m=>[m.index,m.setting,m.completedSteps ?? 0,!!m.locked] as const)
    .sort((a,b)=>a[0]-b[0]);
  return createHash("sha256").update(JSON.stringify(states)).digest("hex");
}

// Identity only. Never interpret an ambiguous action, remove a condition,
// or infer that an earlier request was performed.
function untouched(entry:Action) {
  return entry.status==="deferred" && !!entry.controlSnapshot && !entry.check && !entry.conflict &&
    !entry.pendingCommand && !entry.fulfilledBy && !entry.proposedJourney && !entry.nextJourney && !entry.nextEscort &&
    !entry.release && !entry.steps?.some(s=>s.done);
}

function sameAudience(entry:Action,witnesses:string[]) {
  return witnesses.includes(entry.playerId) && entry.witnesses?.length===witnesses.length &&
    witnesses.every(id=>entry.witnesses!.includes(id));
}

// The specific action keeps the spell receipt; the earlier open request
// references that action without spending another slot.
export function finishHealingRequest(memory:NarrativeMemory,cast:Action,patient:string,witnesses:string[]) {
  if(cast.status!=="resolved" || !cast.evidence || !sameAudience(cast,witnesses)) return;
  const snapshot=controlSnapshot(memory);
  const matching=memory.actions?.filter(a=>untouched(a) && !a.steps?.length &&
    a.playerId===cast.playerId && a.location===cast.location && sameAudience(a,witnesses) &&
    a.controlSnapshot===snapshot && a.intent.trim().replace(/[.!]$/,"").toLowerCase()===`heal ${patient.toLowerCase()}`);
  if(matching?.length!==1) return;
  const [prior]=matching;
  for(const scene of memory.scenes) if(scene.location===cast.location && sameAudience(prior,scene.witnesses))
    scene.deferred=scene.deferred?.filter(line=>line!==prior.evidence);
  prior.status="resolved";
  prior.fulfilledBy=cast.actionId;
  prior.evidence=cast.evidence;
}

function sameRequest(entry:Action,playerId:string,location:string,witnesses:string[],intent:string) {
  return entry.playerId===playerId && entry.location===location && entry.intent.trim()===intent.trim() &&
    sameAudience(entry,witnesses);
}

export function deferredRetry(memory:NarrativeMemory,playerId:string,location:string,witnesses:string[],intent:string) {
  const matches=memory.actions?.filter(a=>untouched(a) && sameRequest(a,playerId,location,witnesses,intent));
  if (!matches?.length) return;
  const snapshot=controlSnapshot(memory);
  const current=matches.filter(a=>a.controlSnapshot===snapshot);
  if (current.length===1) return current[0].actionId;
}

export function waitingRequest(memory:NarrativeMemory,a:Action,location:string,group:string[]) {
  return a.status==="deferred" && a.location===location && group.includes(a.playerId) && !a.steps?.length &&
    !memory.custody?.some(c=>c.permission?.loanActionId===a.actionId) &&
    deferredRetry(memory,a.playerId,location,group,a.intent)===a.actionId;
}

// A subgroup's unanswered questions supply neither evidence nor an obstacle
// to reading public information after reunion. Never persist this projection.
export function publicReadingMemory(memory:NarrativeMemory,location:string,seats:string[]) {
  return {...memory,actions:memory.actions?.filter(a=>!a.witnesses || a.witnesses.length>=seats.length ||
    !a.witnesses.every(id=>seats.includes(id)) || !waitingRequest(memory,a,location,a.witnesses))};
}

const actionRef=(entry:Action)=>createHash("sha256").update(entry.actionId).digest("hex").slice(0,10);
const canWithdraw=(entry:Action)=>openAction(entry) && !entry.pendingCommand &&
  entry.status!=="awaiting-roll" && entry.status!=="pending-effect";
// Repeating a submitted setting in a recovery prompt can recommend it.
const explicitSetting=(entry:Action)=>/\b(?:left|middle|right|low|high)\b/i.test(entry.intent) &&
  /\b(?:socket|key|pin|path|station|selector|peg|bell|gong|note)s?\b/i.test(entry.intent);
function withdrawal(entry:Action,records:Action[],privateReference=false) {
  const intent=entry.intent.replace(/[.!]$/,"");
  const unique=records.filter(a=>a.playerId===entry.playerId && canWithdraw(a) && command(a.intent)===command(intent)).length===1;
  const target=!privateReference && !explicitSetting(entry) && unique && intent.length<=130 && !/[?;"“”]/.test(intent) ? intent : `reference ${actionRef(entry)}`;
  return `Withdraw my action: ${target}`;
}

// Older saves may already contain multiple copies. Bind an explicit second
// option to this exact set so a stale menu cannot cancel a later request.
function copiesOf(entry:Action,records:Action[],witnesses:string[]) {
  if (!untouched(entry) || !sameAudience(entry,witnesses)) return [];
  return records.filter(a=>untouched(a) && a.controlSnapshot===entry.controlSnapshot &&
    sameRequest(a,entry.playerId,entry.location,witnesses,entry.intent));
}
function copyWithdrawal(copies:Action[]) {
  const {intent,location,controlSnapshot}=copies[0];
  const ids=copies.map(a=>a.actionId).sort();
  const ref=createHash("sha256").update(JSON.stringify([ids,intent,location,controlSnapshot])).digest("hex").slice(0,16);
  return `Withdraw my action: all ${ids.length} identical requests, reference ${actionRef(copies[0])}-${ref}`;
}
export const copyWithdrawalPattern=/^withdraw my action: all (\d+) identical requests, reference ([a-f0-9]{10})-[a-f0-9]{16}$/i;
function withdrawalOptions(entry:Action,records:Action[],witnesses:string[],privateTask=false) {
  const suggestions=[withdrawal(entry,records,privateTask)];
  const copies=privateTask ? [] : copiesOf(entry,records,witnesses);
  if (copies.length>1) suggestions.push(copyWithdrawal(copies));
  return {suggestions,suggestionChecks:suggestions.map(()=>null)};
}
/** Personal journal, never public narration. A completed prefix is evidence,
 * not an instruction to do the same work again. */
export function unfinishedReminder(memory:NarrativeMemory|undefined,seat:string,location:string|undefined,roster:string[]) {
  const records=memory?.actions ?? [];
  const tasks=records.filter(a=>a.playerId===seat && canWithdraw(a) && a.witnesses?.includes(seat) &&
    !a.check && ["deferred","partial","interrupted","attempted"].includes(a.status));
  const entry=tasks.find(a=>a.location===location) ?? tasks[0];
  if (!entry) return;
  const remaining=entry.steps?.filter(s=>!s.done).map(s=>s.text).join(", then ") || entry.intent;
  const privateTask=!roster.length || roster.some(id=>!entry.witnesses!.includes(id));
  const cancel=withdrawal(entry,records,privateTask || remaining!==entry.intent || entry.intent.length>90);
  const label=remaining.length>105 ? `${remaining.slice(0,102)}…` : remaining;
  const where=entry.location===location ? "here" : `at ${entry.location.slice(0,45)}`;
  return `Unfinished ${where}: ${label.replace(/[.!?]$/,"")}. To cancel: ${cancel}`;
}
/** Last resort after rejected prose, before any result has been committed.
 * Route a clarification to one owner, without turning an unrelated menu
 * choice into a replacement for their submission. */
export function clarificationDecision(memory:NarrativeMemory|undefined,location:string,witnesses:string[],
  actions:SkillCheckRound["actions"],names:string[]) {
  const records=memory?.actions;
  if (!records || !actions.length || !witnesses.length || actions.some(a=>a.plannedCheck)) return;
  const candidates=actions.flatMap((a,i)=>{
    const entry=records.find(r=>r.actionId===a.actionId);
    if (!entry || !names[i] || entry.location!==location || entry.playerId!==a.playerId ||
        entry.intent!==a.text || !["pending","deferred"].includes(entry.status) || entry.check ||
        entry.conflict || entry.pendingCommand || entry.steps?.some(s=>s.done) ||
        !witnesses.includes(a.playerId) || entry.witnesses?.length!==witnesses.length ||
        !witnesses.every(id=>entry.witnesses!.includes(id))) return [];
    return [{entry,name:names[i]}];
  });
  if (candidates.length!==actions.length) return;
  const {entry,name}=candidates.find(c=>c.entry.status==="deferred") ?? candidates[0];
  const task=entry.steps?.[0]?.text ?? entry.intent;
  // Quoting a player's selection in either field can turn a clarification
  // into a recommendation. The opaque reference still targets this request.
  if (explicitSetting(entry))
    return {playerId:entry.playerId,question:`${name}, which single operation do you want to try first, or do you withdraw that request?`,
      suggestions:[withdrawal(entry,records,true)],suggestionChecks:[null]};
  const label=task.length>150 ? `${task.slice(0,147)}…` : task.replace(/[.!?]$/,"");
  const question=entry.status==="deferred"
    ? `${name}, “${label}” is still open. What would you change about your approach, or do you withdraw the request?`
    : `${name}, for “${label}”, what single step should happen first? You can also withdraw the unfinished request.`;
  return {playerId:entry.playerId,question,suggestions:[withdrawal(entry,records)],suggestionChecks:[null]};
}
// Guided players cannot type the cancellation printed in the journal.
// Only offer an exact retry when it reuses this untouched action's identity.
export function guidedRecovery(memory:NarrativeMemory,location:string,witnesses:string[],eligible:string[]) {
  const entry=memory.actions?.find(a=>a.location===location && sameAudience(a,witnesses) &&
    eligible.includes(a.playerId) && untouched(a) && !explicitSetting(a) && a.intent.length<=130 &&
    deferredRetry(memory,a.playerId,location,witnesses,a.intent)===a.actionId);
  if (!entry) return;
  const cancel=withdrawal(entry,memory.actions!);
  return {playerId:entry.playerId,scene:location,question:`Do you want to try “${entry.intent}” again or leave it for now?`,
    suggestions:[entry.intent,cancel],suggestionChecks:[null,null]};
}

export function pendingDecision(memory:NarrativeMemory|undefined,witnesses:string[],eligible:string[]) {
  const entry=memory?.actions?.find(a=>canWithdraw(a) &&
    eligible.includes(a.playerId) && witnesses.includes(a.playerId) &&
    a.witnesses?.length===witnesses.length && witnesses.every(id=>a.witnesses!.includes(id)));
  if (!entry) return;
  const remaining=entry.steps?.filter(s=>!s.done).map(s=>s.text).join(", then ") || entry.intent;
  const intent=explicitSetting(entry) ? "Operate the mechanism" :
    remaining.length>190 ? `${remaining.slice(0,186)}…` : remaining.replace(/[.!?]$/,"");
  return {playerId:entry.playerId,question:`Your earlier action at ${entry.location} is unfinished: “${intent}.” How do you want to finish it, or do you withdraw it?`,
    ...withdrawalOptions(entry,memory!.actions!,witnesses)};
}

/** A later outcome can make an earlier request obsolete, but cannot supply
 * consent or credit its owner with another hero's work. Ask before retiring it. */
export function recoveryDecision(memory:NarrativeMemory|undefined,witnesses:string[],eligible:string[],
  closing=false, recentIds:string[]=[],plan?:CampaignPlan,changedPuzzle?:number) {
  if (!memory?.actions || !witnesses.length) return;
  const shared=(a:Action)=>a.witnesses?.length===witnesses.length && witnesses.every(id=>a.witnesses!.includes(id));
  const records=memory.actions;
  const stalled=records.find(a=>recentIds.includes(a.actionId) && shared(a) && a.repeatedDeferral && canWithdraw(a) &&
    a.status==="deferred" && !a.conflict && !a.check && eligible.includes(a.playerId) && witnesses.includes(a.playerId));
  if (stalled && !closing) {
    const step=explicitSetting(stalled) ? "Operate the mechanism" : stalled.steps?.find(s=>!s.done)?.text ?? stalled.intent;
    return {playerId:stalled.playerId,question:`“${step.slice(0,155)}” is still unfinished. What would you change about the approach, or do you withdraw that request?`,
      ...withdrawalOptions(stalled,records,witnesses)};
  }
  const completed=records.filter(a=>recentIds.includes(a.actionId) && shared(a) &&
    ["resolved","success"].includes(a.status) && a.evidence && !superseded(memory,a.evidence));
  for (const entry of records) {
    if (!canWithdraw(entry) || !eligible.includes(entry.playerId) || !witnesses.includes(entry.playerId) ||
        recentIds.includes(entry.actionId)) continue;
    const privateTask=!shared(entry);
    if (privateTask && (!closing || !entry.witnesses?.includes(entry.playerId))) continue;
    const remaining=entry.steps?.find(s=>!s.done)?.text ?? entry.intent;
    const label=explicitSetting(entry) ? "Operate the mechanism" : remaining;
    if (!privateTask && plan && (closing || changedPuzzle!==undefined)) {
      const areas=plan.areas.filter(a=>a.name===entry.location);
      const matches=areas.length===1 && plan.preparation?.puzzles.flatMap((p,index)=>
        p.areaId===areas[0].id && requestsControl(p,remaining) ? [index] : []);
      if (matches && matches.length===1 && (closing || matches[0]===changedPuzzle)) {
        const saved=memory.mechanisms?.find(m=>m.index===matches[0] && m.outcome &&
          witnesses.every(id=>m.witnesses?.includes(id)));
        if (saved) {
          const state=saved.outcome==="bypassed" ? "bypassed" : "solved";
          return {playerId:entry.playerId,
            question:`The mechanism at ${entry.location} was already ${state}. Your request “${label.slice(0,140)}” is still open. Do you withdraw it, or is there something else you meant to do?`,
            ...withdrawalOptions(entry,records,witnesses)};
        }
      }
    }
    const operation=(s:string)=>{
      if (interpret(s).condition || /[?;"“”]|[.!]\s*\S/.test(s)) return;
      return command(directRequest(s)).match(/^(?:help .{1,50}? (?:to )?)?(move|open|close|secure|lift|repair|lower|raise|clear|unlock|light|extinguish|pull|press|turn|place|ring|strike) (.+?)(?: (?:to|from|away|into|onto|with|for|at) .+)?$/);
    };
    const match=operation(remaining);
    const related=!privateTask && match && completed.find(a=>{
      const later=operation(a.intent);
      if (!later || entry.location!==a.location || later[1]!==match[1]) return false;
      const target=later[2];
      const shorter=target.length<=match[2].length ? target : match[2];
      return shorter.length>=3 && !/^(it|this|that|one|them|him|her)$/.test(shorter) &&
        ` ${target}`.endsWith(` ${shorter}`) && ` ${match[2]}`.endsWith(` ${shorter}`) && wordsIn(a.evidence!,shorter);
    });
    if (!closing && !related) continue;
    const context=related && !explicitSetting(entry) && !explicitSetting(related) && related.evidence!.length<=180 ? `${related.evidence} ` : "";
    const task=privateTask ? "an earlier private action" : `“${label.slice(0,155)}”`;
    return {playerId:entry.playerId,question:`${context}You still have ${task} open. Is anything left to do, or do you withdraw the unfinished request?`,
      ...withdrawalOptions(entry,records,witnesses,privateTask)};
  }
}
/** Only the originating seat may explicitly cancel its own unfinished action.
 * A departure leaves all other commitments open for the return visit. */
export function withdrawIntent(memory: NarrativeMemory, playerId: string, text: string, witnesses?:string[]) {
  const group=text.trim().match(copyWithdrawalPattern);
  if (group) {
    if (!witnesses || !memory.actions) return;
    const anchors=memory.actions.filter(a=>a.playerId===playerId && actionRef(a)===group[2]);
    if (anchors.length!==1) return;
    const copies=copiesOf(anchors[0],memory.actions,witnesses);
    if (copies.length<2 || copyWithdrawal(copies)!==text.trim()) return;
    for (const copy of copies) abandon(memory,copy);
    return anchors[0].actionId;
  }
  const target = text.trim().match(/^(?:I )?(?:withdraw|cancel|abandon) (?:my action: )?([^?;"“”]+)$/i)?.[1];
  if (!target) return;
  const ref=target.match(/^reference ([a-f0-9]{10})[.!]?$/i)?.[1]?.toLowerCase();
  const matches = memory.actions?.filter(a => a.playerId === playerId && canWithdraw(a) &&
    (ref ? actionRef(a)===ref : command(a.intent) === command(target)));
  if (matches?.length !== 1) return;
  abandon(memory,matches[0]);
  return matches[0].actionId;
}
function abandon(memory:NarrativeMemory,entry:Action) {
  for (const held of memory.custody ?? []) if (held.permission?.loanActionId===entry.actionId) delete held.permission;
  for (const scene of memory.scenes)
    if (scene.location === entry.location &&
        (entry.witnesses ? sameAudience(entry,scene.witnesses) : scene.witnesses.includes(entry.playerId)))
      scene.deferred = scene.deferred?.filter(line => line !== entry.evidence && line !== entry.intent);
  entry.status = "abandoned";
  if (entry.conflict) {
    const target = entry.conflict;
    delete entry.conflict;
    const remaining = memory.actions?.filter(a => a.location === entry.location && a.conflict === target && openAction(a)) ?? [];
    if (remaining.length === 1) delete remaining[0].conflict;
  }
}
// A shortened continuation needs independent evidence for the full object
// and destination. Merely mentioning a similar object cannot finish the job.
function continuedWork(step:string,text:string,quote:string,actor:string) {
  if (interpret(text).clarify || /[?;"“”]|[.!]\s*\S/.test(text)) return false;
  const job=command(step).match(/^help (hang|attach|tie|secure|mount|fasten) ([\p{L} -]+) (?:on|to|across|against) ([\p{L} -]+)$/u);
  const retry=command(text).match(/^continue helping (\p{L}+) ([\p{L} -]+)$/u);
  if (!job || !retry || retry[1]!==job[1] || !` ${job[2]}`.endsWith(` ${retry[2]}`)) return false;
  const line=command(quote.split(/[.!?;,]/)[0]);
  return ["on","to","across","against"].some(prep=>{
    const target=`${job[2]} ${prep} ${job[3]}`;
    if (line===`${command(actor)} ${job[1]}s ${target}` || line===`${command(actor)} helps ${job[1]} ${target}`) return true;
    return job[1]==="hang" && line===`${command(actor)} secures ${target}` && /\bnow hangs\b/i.test(quote.split(/[.!?]/)[0]);
  });
}

// The first step is a request to work together. Agreement proves delivery,
// never the inspection itself. Require the same companion and work surface
// again in the later, independently checked observation.
function jointInspectionRequest(intent:string,evidence:string,actor:string) {
  const request=command(intent).match(/^ask (\p{L}+) to open ((?:\p{L}+ ){0,2}(\p{L}+)) with me and ((?:examine|inspect|study) (\p{L}+ and \p{L}+)(?: for signs of trouble)?)$/u);
  if (!request || nonEvent(evidence) || /[?;"“”]|[.!]\s*\S/.test(intent) ||
      /\b(?:another|other|different|instead|refuses?|declines?|pretends?|unless|if)\b/i.test(evidence)) return;
  const [,person,object,surface,task,targets]=request;
  const [asked,answer]=evidence.split(/(?<=[.!?])\s+/);
  if (!answer || command(asked)!==`${command(actor)} asks ${person} to open ${object} and ${task}` ||
      !new RegExp(`^${person} agrees and together (?:you|they) open (?:\\p{L}+ ){0,2}${surface}$`,"u").test(command(answer.replace(/agrees, and/i,"agrees and").split(/[;,]/)[0])) ||
      thwarted(asked)) return;
  return {person,surface,targets};
}

function continuedInspection(prior:Action,text:string,quote:string,actor:string) {
  if (!prior.evidence || prior.steps?.length!==2 || !prior.steps[0].done || prior.steps[1].done ||
      nonEvent(quote) || checkSetback(text,quote)) return false;
  const work=jointInspectionRequest(prior.intent,prior.evidence,actor);
  if (!work) return false;
  const {person,surface,targets}=work;
  const continuation=command(text).match(/^continue (?:examining|inspecting|studying) (.+)$/u);
  return continuation?.[1]===`${targets} with ${person}` &&
    new RegExp(`^${command(actor)} (?:examines|inspects|studies) ${targets} (?:in|on) open ${surface} with ${person} and (?:finds|observes|notices) `,"u").test(command(quote));
}

export function trackActions(memory: NarrativeMemory, location: string, round: SkillCheckRound,
  outcomes: StoryUpdate["outcomes"], awaiting?: string, combat = false, simulated = false, witnesses?: string[],
  actors?: string[],areaId?:string|null,plan?:CampaignPlan|null) {
  const records = memory.actions ?? [];
  if (outcomes?.length && areaId) expireJourneys(memory);
  const contested = contestedActions(round.actions,actors);
  const gift=sharedServing(round.actions.map(a=>a.text));
  if (gift && actors?.length===2 && witnesses && !simulated && !round.results.length &&
      (!gift.shares || gatheredShares(memory,gift.item,location,witnesses,round.actions.map(a=>a.playerId),actors)) &&
      !memory.custody?.some(c=>c.item===gift.item) && round.actions.every((a,i)=>a.actionId &&
        witnesses.includes(a.playerId) && !records.some(r=>r.actionId===a.actionId && !openAction(r)) &&
        outcomes?.some(o=>o.action===i && o.status==="resolved" && o.together?.includes(1-i) &&
          o.quote===servingQuote(gift,actors)))) {
    (memory.custody??=[]).unshift({item:gift.item,holder:gift.holder,...(!gift.shares && {owner:gift.holder}),mode:"handoff",
      quote:servingQuote(gift,actors),witnesses,areaId:areaId??undefined});
  }
  for (const [i,a] of round.actions.entries()) if (!records.some(r => r.actionId === a.actionId && r.status!=="pending") &&
      outcomes?.some(o=>o.action===i && ["resolved","abandoned"].includes(o.status))) withdrawIntent(memory, a.playerId, a.text,witnesses);
  const current = round.actions.flatMap<Action>(({ playerId, text, actionId }, i) => {
    if (!actionId) return [];
    const previous = records.find((entry) => entry.actionId === actionId);
    if (previous && !openAction(previous)) return [previous];
    const result = outcomes?.find(({ action }) => action === i);
    // An absent result is not a fresh submission. A check for another
    // seat or a discarded draft cannot erase work, costs or a pending effect.
    const roll = round.results.find((entry) => entry.playerId === playerId);
    if (previous && !result && (previous.pendingCommand || previous.status==="pending-effect" ||
        previous.status==="partial" || previous.status==="deferred" && !combat && awaiting!==playerId && !roll && !simulated))
      return [roll && !previous.check ? {...previous,check:roll.summary.slice(0,400)} : previous];
    if (previous?.status === "deferred" && result && previous.evidence !== result.quote) {
      for (const scene of memory.scenes) if (scene.location === location && scene.witnesses.includes(playerId) &&
          (!previous.witnesses || previous.witnesses.length === scene.witnesses.length &&
            scene.witnesses.every(id => previous.witnesses!.includes(id))))
        scene.deferred = scene.deferred?.filter(line => line !== previous.evidence);
    }
    const status = result?.status ?? (combat ? "interrupted" : awaiting === playerId && !roll ? "awaiting-roll"
      : simulated && !awaiting ? "resolved" : previous?.status === "deferred" ? "deferred" : "pending");
    const parts = clauses(text);
    const actor = actors?.[i];
    const resolved = status === "success" || status === "resolved";
    const grant=permissionRequest(text);
    if (grant && resolved && actor && result && witnesses?.includes(playerId) &&
        command(result.quote)===`${command(actor)} lets ${grant.recipient} take ${grant.item}`) {
      const held=memory.custody?.find(c=>c.item===grant.item && c.holder===command(actor));
      if (held) held.permission={recipient:grant.recipient,location,witnesses,quote:result.quote};
    }
    let prefix = true;
    const steps = parts.length > 1 ? parts.map((part,j) => {
      const done = prefix && (resolved || !!previous?.steps?.[j]?.done ||
        !!(status === "partial" && result && actor && (transfer(part)
          ? j === 0 && transferEvidence(memory,actor,text,result.quote)
          : j===0 && !!jointInspectionRequest(text,result.quote,actor) ||
            stepEvidence(text,result.quote).some(sentence => confirmsVerb(part,sentence,actor)))));
      prefix = done;
      return {text:part,done};
    }) : undefined;
    const receipt = actors && round.actions.some((other,j) => reciprocal(other.text,text,actors[j],actor) &&
      outcomes?.some(o => o.action === j && ["resolved","success"].includes(o.status)));
    if (!receipt && actor && result && !previous?.steps?.[0]?.done && (resolved || steps?.[0].done)) {
      const pickup=recordTransfer(memory,actor,text,result.quote,witnesses ?? []);
      const loanId=pickup?.prior?.permission?.loanActionId;
      if (loanId && pickup && pickup.holder===command(actor) && witnesses && !simulated && !contested.has(i)) {
        const loan=records.find(r=>r.actionId===loanId && untouched(r) && sameAudience(r,witnesses) &&
          r.location===location && r.evidence===pickup.prior?.permission?.quote);
        if (loan && pickup.prior?.permission?.recipient===pickup.holder) {
          for (const scene of memory.scenes) if (scene.location===location && sameAudience(loan,scene.witnesses))
            scene.deferred=scene.deferred?.filter(line=>line!==loan.evidence);
          loan.status="resolved";
          loan.evidence=result.quote;
          loan.fulfilledBy=actionId;
        }
      }
      // A short confirmation can omit the landmark. Reconcile only after
      // the validated custody receipt independently names that exact source.
      if (pickup && !simulated && resolved && !contested.has(i) && witnesses?.includes(playerId) &&
          pickup.holder===command(actor) && pickup.request.mode==="possession" && pickup.moved===1 &&
          pickup.observed.from && /^(?:beside|behind|under|near|inside|beneath) /.test(pickup.observed.from) &&
          ["take","collect","pick up"].some(verb=>command(text)===`${verb} ${pickup.item}`) && parts.length===1) {
        const snapshot=controlSnapshot(memory);
        const candidates=records.filter(r=>{
          if (r.status!=="deferred" || r.conflict || r.check || r.steps?.some(s=>s.done) ||
              r.playerId!==playerId || r.location!==location || r.controlSnapshot!==snapshot ||
              r.witnesses?.length!==witnesses.length || !witnesses.every(id=>r.witnesses!.includes(id)) ||
              round.actions.some(a=>a.actionId===r.actionId)) return false;
          const request=command(r.intent).replace(/^(?:take|collect|pick up) /,"").replace(/ before (?:heading onward|leaving|moving on)$/,"");
          return /^(?:take|collect|pick up) /.test(command(r.intent)) && request===`${pickup.item} from ${pickup.observed.from}`;
        });
        if (candidates.length===1) {
          const prior=candidates[0];
          for (const scene of memory.scenes) if (scene.location===location && scene.witnesses.length===witnesses.length &&
              witnesses.every(id=>scene.witnesses.includes(id)))
            scene.deferred=scene.deferred?.filter(line=>line!==prior.evidence);
          prior.status="resolved";
          prior.evidence=result.quote;
          prior.steps?.forEach(s=>s.done=true);
        }
      }
    }
    const supply=areaId && plan?.length==="one-off" && plan.openingAreaId===areaId &&
      plan.areas.find(a=>a.id===areaId && a.name===location)?.movingItems;
    if(supply && !simulated && !combat && !contested.has(i) && actor && witnesses && result?.status==="success" &&
        roll?.success && roll.skill===supply.check.skill && roll.challengeId===null && !previous?.conflict) {
      const snapshot=controlSnapshot(memory);
      const matching=records.filter(r=>untouched(r) && !r.steps?.length && r.playerId===playerId &&
        r.location===location && sameAudience(r,witnesses) && r.controlSnapshot===snapshot &&
        !round.actions.some(a=>a.actionId===r.actionId) && caughtBeforeDeadline(supply,actor,r.intent,text,result.quote));
      if(matching.length===1) {
        const [prior]=matching;
        for(const scene of memory.scenes) if(scene.location===location && scene.witnesses.length===witnesses.length &&
            witnesses.every(id=>scene.witnesses.includes(id)))
          scene.deferred=scene.deferred?.filter(line=>line!==prior.evidence);
        prior.status="resolved";
        prior.fulfilledBy=actionId;
        prior.evidence=result.quote;
      }
    }
    // A later, independently validated submission can finish the next step.
    // Keep its own receipt (including any cost), and never replay the prefix.
    if (resolved && actor && result && !simulated && witnesses?.includes(playerId) && parts.length===1 &&
        !contested.has(i) && completed(round,i,status)) {
      const ordinary=completedIntent(text,result.quote,actor);
      const candidates=records.filter(r=>r.status==="partial" && r.playerId===playerId && r.location===location &&
        !r.conflict && !r.check && !r.pendingCommand && r.witnesses?.length===witnesses.length && witnesses.every(id=>r.witnesses!.includes(id)) &&
        !round.actions.some(a=>a.actionId===r.actionId) && r.steps?.[0]?.done).filter(r=>{
          const step=r.steps?.find(s=>!s.done)?.text;
          return step && (ordinary && (command(step)===command(text) || continuedWork(step,text,result.quote,actor)) ||
            roll?.success && ["investigation","perception"].includes(roll.skill ?? "") &&
            !!r.evidence && !superseded(memory,r.evidence) &&
            (!plan || plan.areas.filter(a=>a.name===location).length===1) &&
            continuedInspection(r,text,result.quote,actor));
        });
      if (candidates.length===1) {
        const prior=candidates[0];
        const next=prior.steps!.find(s=>!s.done)!;
        const joint=/^continue (?:examining|inspecting|studying) /i.test(text) && continuedInspection(prior,text,result.quote,actor);
        next.done=true;
        if (prior.steps!.every(s=>s.done)) {
          prior.status="resolved";
          if (joint) prior.fulfilledBy=actionId;
        }
      }
    }
    const target=resolved && actor && result && areaId && completed(round,i,result.status) &&
      releaseTarget(text,result.quote,actor,plan?.areas.find(a=>a.id===areaId)?.description);
    const eligible=areaId && plan && actor && result && !combat && !simulated && !contested.has(i) &&
      round.actions.length===1 && witnesses && witnesses.includes(playerId) &&
      (completed(round,i,status) || status==="partial" && !roll && !round.actions[i].plannedCheck);
    const journey=eligible &&
      agreedJourney(plan,memory,areaId,actor,text,result.quote,witnesses);
    const escort=eligible && !journey && round.party && !previous?.conflict && !previous?.check && !steps?.length &&
      escortLeg(plan,memory,areaId,actor,text,result.quote,witnesses);
    return [{ actionId, playerId, location, intent: text, status, witnesses: previous?.witnesses ?? witnesses,
      ...(escort && {nextEscort:escort}),
      ...(journey && {nextJourney:journey}),
      ...(status==="deferred" && result?.proposedJourney && areaId===result.proposedJourney.from &&
        !combat && !simulated && !roll && !contested.has(i) && round.actions.length===1 &&
        {proposedJourney:result.proposedJourney}),
      ...(target && actor && areaId && {release:{actor,areaId,target}}),
      ...(["pending","attempted","deferred","interrupted"].includes(status) && {
        controlSnapshot:previous?.controlSnapshot ?? controlSnapshot(memory)}),
      ...(status==="deferred" && (previous?.repeatedDeferral || previous?.status==="deferred" && result) &&
        {repeatedDeferral:true as const}),
      steps, conflict: resolved ? undefined : contested.get(i) ?? previous?.conflict,
      evidence: result?.quote ?? previous?.evidence, check: roll?.summary.slice(0, 400) ?? previous?.check }];
  });
  memory.actions = [...current, ...records.filter((entry) => !current.some((item) => entry.actionId === item.actionId))]
    .sort((a, b) => Number(openAction(b)) - Number(openAction(a)));
}
export const openAction = (entry: Action) => ["pending", "attempted", "awaiting-roll", "deferred", "interrupted", "pending-effect"].includes(entry.status)
  || (entry.status === "partial" && (!entry.steps?.length || entry.steps.some(s => !s.done)));

// An unconscious seat cannot withdraw a stale commitment. A witnessed,
// paid bypass makes that particular move impossible even after recovery.
function bypassedCommitment(play:CampaignPlay,action:Action,party:Character[]) {
  if(!play.plan || action.status!=="deferred" || action.check || action.steps?.length ||
      action.witnesses?.length!==party.length || !party.every(h=>action.witnesses!.includes(h.playerId!))) return false;
  const sites=play.plan.areas.filter(a=>a.name===action.location);
  if(sites.length!==1) return false;
  const event=preparedMove(play.plan,sites[0].id,action.intent,new Set());
  if(!event || event.kind==="bypassed" || event.moves?.length!==1) return false;
  const puzzle=play.plan.preparation?.puzzles[event.index];
  const saved=play.narrative?.mechanisms?.filter(m=>m.index===event.index);
  return !!puzzle && commitsChoice(puzzle,event) && saved?.length===1 && saved[0].outcome==="bypassed" &&
    !!saved[0].cost && saved[0].cost===puzzle.mechanics?.bypassCost &&
    action.witnesses.every(id=>saved[0].witnesses?.includes(id));
}

/** Only after a recorded climactic outcome. Retain the original evidence,
 * audience, costs and completed steps; death is neither success nor consent. */
export function blockAfterDeath(play:CampaignPlay,party:Character[],result:"victory"|"defeat"="defeat") {
  if (play.plan?.length!=="one-off" || play.session.partyScenes?.length ||
      !party.length || party.some(h=>!h.playerId) || new Set(party.map(h=>h.playerId)).size!==party.length) return false;
  const dead=new Set(party.filter(h=>heroStatus(h)==="dead").map(h=>h.playerId));
  if(result==="defeat" ? dead.size!==party.length : !party.some(h=>heroStatus(h)==="standing")) return false;
  let changed=false;
  for (const action of play.narrative?.actions ?? []) {
    if (!canWithdraw(action)) continue;
    if(result==="victory" && (action.conflict || action.proposedJourney || action.nextJourney || action.nextEscort ||
        action.release || !action.witnesses?.includes(action.playerId))) continue;
    const died=dead.has(action.playerId);
    if(!died && !(result==="victory" && party.some(h=>h.playerId===action.playerId && heroStatus(h)!=="standing") &&
        bypassedCommitment(play,action,party))) continue;
    action.status="blocked";
    changed=true;
    action.evidence ??= died ? "The hero died before finishing this action." : "The party already used the backup.";
  }
  return changed;
}

export function withdrawCheck(play: CampaignPlay) {
  const decision=play.session.decision;
  const check=decision?.skillCheck;
  if (!check || !decision.playerId) return;
  // The round includes other seats and possibly their completed rolls.
  // Only players still addressed by the open prompt lose this attempt.
  const waiting = new Set([decision.playerId, ...(check.others ?? []).map(o => o.playerId)]);
  for (const action of play.narrative?.actions ?? []) {
    if (waiting.has(action.playerId) && openAction(action) && !action.pendingCommand &&
        action.status!=="pending-effect" && !action.check &&
        check.round.actions.some(a=>a.playerId===action.playerId && a.actionId===action.actionId)) {
      action.status = "blocked";
      action.evidence ??= "The pending check was withdrawn.";
    }
  }
}

/** Never summarize raw prompts, intentions, backstage changes or another group's discoveries. */
export function storyReminder(play: CampaignPlay, seat: string, host: boolean, roster: string[] = []): string[] {
  if (play.session.status === "lobby") return [];
  const progress = campaignProgress(play);
  const group = play.session.partyScenes?.find(({ playerIds }) => playerIds.includes(seat)) ??
    (host ? play.session.partyScenes?.[0] : undefined);
  const location = play.session.partyScenes?.length
    ? group && (!host || (roster.length && roster.every(id => group.playerIds.includes(id)))) ? group.location : undefined
    : play.plan?.areas.find(({ id }) => id === progress.currentAreaId)?.name;
  // A host may play this aloud to the whole table, even during a split.
  const audience = host ? roster : [seat];
  const shared = ({ witnesses }: { witnesses: string[] }) => audience.length > 0 && audience.every((id) => witnesses.includes(id));
  const scene = play.narrative?.scenes.find((entry) => shared(entry) && entry.location === location);
  const quest = progress.quests.find(({ status, id }) => status === "active" && id === progress.pinnedQuestId) ??
    progress.quests.find(({ status }) => status === "active");
  const settled = settledPuzzles(play.narrative, progress);
  const valid=(line:string)=>!superseded(play.narrative,line);
  const clues=play.narrative?.puzzles.filter(entry=>entry.witnesses.length && !settled.has(entry.index) &&
    location && play.plan?.areas.find(({id})=>id===play.plan?.preparation?.puzzles[entry.index]?.areaId)?.name===location);
  const clue=clues?.flatMap(entry=>entry.clues.slice().reverse()).find(valid);
  const current = play.narrative?.world?.find(entry=>entry.witnesses.length);
  // Share published facts across locations, never a remote scene's pending
  // actions, unrevealed developments or private preparation.
  const discovery=play.narrative?.ledger?.find(e=>e.kind==="discovery" && e.witnesses.length && valid(e.quote));
  const reminder=host ? undefined : unfinishedReminder(play.narrative,seat,location,roster);
  const lines = [...new Set([location, scene?.goal ?? quest?.title, scene?.danger, current?.quote, scene?.facts.at(-1),reminder,
    discovery?.quote,clue, scene?.recent.at(-1) ?? quest?.updates?.at(-1)?.text]
    .filter((line): line is string => !!line && (line === current?.quote || valid(line)))
    .map((line) => line.length > 280 ? `${line.slice(0, 276).replace(/\s+\S*$/, "")}…` : line))];
  // The latest passage often repeats a witnessed fact before adding a reaction.
  return lines.filter(line => line === location || !lines.some(other => other.startsWith(`${line} `) || other.startsWith(`${line}\n`)));
}
