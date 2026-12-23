import type { CampaignPlan, CampaignPlay, Character, NarrativeMemory, PlayerDecision, RequestDecisionInput, SkillCheckRound, StoryOperation } from "@dnd/shared";
import { canChooseSuggestion } from "@dnd/shared";
import { authoredCheck } from "./story-benefits";
import { preparedRequest, passageTarget, passageTerms } from "./story-passage";
import { preparedMove, readingInspection } from "./story-puzzles";
import { nextBattle, travelObstacle, unavailableStations } from "./story-route";
import { controlSnapshot, emptyMemory, journeyOptions } from "./story-state";

type Menu=Pick<RequestDecisionInput,"suggestions"|"suggestionAudiences"|"suggestionChecks"> & {
  operations?:(StoryOperation|null)[];
};
type Action=SkillCheckRound["actions"][number];

// Once the party is working a single device, one hero handles the
// controls at a time. The initial readings can still be divided up.
export function firstDeviceChoice(play:CampaignPlay,d:PlayerDecision) {
  if(!play.plan?.prepared || play.session.disruptiveActions!=="guided" || d.scene ||
    d.playerId!==null || d.targeted || d.suggestionAudiences || d.suggestionChecks?.some(Boolean) ||
    d.answers.some(a=>a.input.kind==="suggestion" || a.input.kind==="custom")) return false;
  const here=play.progress?.currentAreaId;
  const stations=play.plan.preparation?.puzzles.filter(p=>p.areaId===here);
  const puzzle=stations?.length===1 ? stations[0] : undefined;
  const area=play.plan.areas.find(a=>a.id===here);
  const move=d.operations?.some(o=>o?.kind==="device");
  const inspection=puzzle?.context && readingInspection(puzzle);
  const inspecting=inspection && d.suggestions.includes(inspection.suggestion) &&
    !puzzle?.writtenSources?.some(s=>d.suggestions.includes(`Read the ${s}`));
  return !!(move || inspecting) &&
    d.suggestions.every((s,i)=>d.operations?.[i]?.kind==="device" || s==="Compare the clues" || s==="Ask for a hint" ||
      inspecting && s===inspection.suggestion ||
      puzzle?.context && (puzzle.writtenSources?.some(source=>s===`Read the ${source}`) ||
        area?.observations?.some(o=>(o.publicReply || o.kind==="read" || o.onArrival ||
          o.kind==="ask" && o.requires) && o.commands?.includes(s))) ||
      s==="Step away" && d.suggestions.length===2 && !d.operations?.[i]);
}
type Scene={plan:CampaignPlan; here:string; memory?:NarrativeMemory; party:Character[]; settled:Set<number>};

// Build choices against the world after the preceding turn has committed.
// No saved prose, answers, puzzle solutions or DCs are projected to clients.
export function passageOption({plan,here,memory,settled}:Omit<Scene,"party">) {
  const index=nextBattle(plan,memory,settled);
  const terms=index===undefined ? undefined : passageTerms(plan,index);
  if (!terms || terms.from!==here || travelObstacle(plan,here,terms.to,memory,settled)?.encounter!==index) return;
  return {terms,prepared:plan.encounters[terms.encounter].prep?.passage,
    text:`Ask the ${terms.defenders} for passage`,reason:`Convince the ${terms.defenders} to allow passage.`};
}

// Prepare the standard appeal before anyone sees a choice. A deal with
// different stakes or leverage stays with the DM for adjudication.
export function preparedAppeal(scene:Omit<Scene,"party">,text:string) {
  const option=passageOption(scene);
  if (!option?.prepared || (text!==option.text && !preparedRequest(scene.plan,option.terms,text)) ||
      authoredCheck(scene.plan,scene.here,text)) return;
  return {skill:"persuasion" as const,dc:option.prepared.dc,reason:option.reason};
}

/** Only an active earlier encounter can offer this choice. Preparing the
 * menu neither grants permission nor commits the party to combat. */
export function guardedMenu(scene:Omit<Scene,"party">) {
  const option=passageOption(scene);
  if(!option?.prepared) return;
  const check=preparedAppeal(scene,option.text);
  if(!check) return;
  return {playerId:null,question:`The ${option.terms.defenders} guard the way ahead. Do you ask for passage, confront them or step back?`,
    suggestions:[option.text,"Confront the opposition","Step back"],suggestionChecks:[check,null,null]};
}

export function prepareMenu(scene:Scene,menu:Menu) {
  const suggestionChecks=menu.suggestionChecks?.map((check,i)=>{
    if (menu.suggestionAudiences?.[i] || check?.skill!=="persuasion") return check;
    return preparedAppeal(scene,menu.suggestions[i]) ?? check;
  });
  return {suggestionChecks,operations:compileOptions(scene,{...menu,suggestionChecks})};
}

export function compileOptions(scene:Scene,menu:Menu) {
  const {plan,here,memory,party,settled}=scene;
  if (plan.length!=="one-off" || !menu.suggestions.length) return;
  const unavailable=unavailableStations(plan,memory,settled);
  const passage=passageOption(scene);
  const invitations=journeyOptions(plan,memory,here,party,settled);
  const operations=menu.suggestions.map((text,i):StoryOperation|null=>{
    if (menu.suggestionAudiences?.[i]) return null;
    const check=menu.suggestionChecks?.[i];
    if (check) {
      if (!passage || check.skill!=="persuasion" || authoredCheck(plan,here,text)) return null;
      const target=passageTarget(plan,here,text,check.reason);
      return target?.encounter===passage.terms.encounter ? {kind:"passage",...target} : null;
    }
    const trip=invitations.find(o=>o.request===text);
    if (trip) return {kind:"invite",from:here,npc:trip.npc,to:trip.to,preparationId:trip.preparationId};
    const move=preparedMove(plan,here,text,unavailable,memory?.mechanisms,undefined,settled);
    if (!move?.moves?.length || move.moves.length>16) return null;
    return {kind:"device",from:here,station:move.index,moves:move.moves,state:controlSnapshot(memory ?? emptyMemory())};
  });
  if (operations.some(Boolean)) return operations;
}

// A saved binding is a constraint, never authority. Reject stale choices
// instead of silently applying the same words to a different object.
export function selectedMove({plan,here,memory,settled}:Scene,action:Action) {
  const op=action.operation;
  if (op?.kind!=="device" || op.from!==here || action.plannedCheck ||
      op.state!==controlSnapshot(memory ?? emptyMemory())) return;
  const move=preparedMove(plan,here,action.text,unavailableStations(plan,memory,settled),memory?.mechanisms,op.station,settled);
  if (move?.moves?.join(",")===op.moves.join(",")) return move;
}

export function currentOption(scene:Scene,action:Action) {
  const op=action.operation;
  if (!op) return true;
  if (action.suggestionIndex===undefined || op.from!==scene.here) return false;
  const {plan,here,memory,party,settled}=scene;
  switch (op.kind) {
    case "passage": {
      const gate=passageOption(scene)?.terms;
      return gate?.encounter===op.encounter && gate.to===op.to && gate.defenders===op.defenders &&
        action.plannedCheck?.skill==="persuasion" &&
        (preparedAppeal(scene,action.text)?.dc ?? action.plannedCheck.dc)===action.plannedCheck.dc &&
        passageTarget(plan,here,action.text,action.plannedCheck.reason)?.encounter===gate.encounter;
    }
    case "invite": return !action.plannedCheck && journeyOptions(plan,memory,here,party,settled)
      .some(o=>o.npc===op.npc && o.to===op.to && o.preparationId===op.preparationId && o.request===action.text);
    case "device": return !!selectedMove(scene,action);
  }
}

// Live clients select an index. Simulated players submit text, so only a
// unique, visible exact match can stand in for selecting an option.
export function selectedTerms(decision:Menu|undefined,seat:string,text:string,index?:number) {
  const visible=decision?.suggestions.flatMap((label,i)=>
    label===text && (index===undefined || index===i) && canChooseSuggestion(decision,i,seat) ? [i] : []);
  if (visible?.length!==1) return;
  const suggestionIndex=visible[0];
  const operation=decision?.operations?.[suggestionIndex];
  return {suggestionIndex,plannedCheck:decision?.suggestionChecks?.[suggestionIndex],...(operation && {operation})};
}
