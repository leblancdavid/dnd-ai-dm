import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { CampaignPlaySchema, type SkillCheckRound } from "@dnd/shared";
import { inspectionResult } from "../src/story-intent";
import { bindDecision, mergeOutcomes, recoverAfterRound, selectedTerms, storyAdjudication, submitStoryRound } from "../src/story-adjudication";
import { localProposal } from "../src/story-local";
import { dmGuide } from "../src/dm-guide";
import { compileKeyBank } from "../src/story-key-bank";
import { preparedPassage } from "../src/story-puzzles";
import { expandEvidence, recallScene, rememberOpening, rememberScene, viewpoint, type StoryUpdate } from "../src/story-memory";
import { assessTurn, commitTurn, verifyReplay, type ReplayCase, type ReplayTurn } from "../src/story-replay";
import { storyReport } from "../src/story-report";
import { informationRound, inspectionProof, interruptedExchange, sharedRequest, unansweredRound } from "../src/story-round";
import { challengeId, recordedOutcomes } from "../src/story-benefits";
import { checkDisposition, clarificationDecision, emptyMemory, endingError, openAction, pendingDecision, recoveryDecision, trackActions, withdrawIntent } from "../src/story-state";

const fixture=(file:string)=>readFileSync(new URL(`fixtures/${file}`,import.meta.url),"utf8");
const fixed:Pick<ReplayTurn,"plan"|"party"> & {turns:ReplayCase[]}=JSON.parse(fixture("story-state.json"));
function snapshot(title:string) {
  const row=fixed.turns.find(t=>t.title===title)!;
  return structuredClone({...row,before:{...row.before,plan:fixed.plan,party:fixed.party}});
}

test("a witnessed equipment loan needs the recipient's answer and preserves ownership across reload",()=>{
  const t=snapshot("opening").before;
  const {plan,party,view}=t;
  const area=plan.areas.find(a=>a.id===view.areaId)!;
  const propose=(memory:ReplayTurn["memory"],seat:number,text:string,id=`loan-${seat}`)=>{
    const hero=party[seat];
    const actions=[{playerId:hero.playerId!,characterId:hero.id,text,actionId:id}];
    const round={actions,results:[],party:true};
    submitStoryRound(plan,memory,view,party,round);
    const proposal=localProposal({...round,area,plan,party,memory,settled:new Set(),battleWon:false,puzzleScene:false});
    if (proposal?.kind!=="decision") return;
    const turn={...t,memory,round,text:proposal.text,question:proposal.prompt.question,update:proposal.prompt.story};
    const assessment=assessTurn(turn);
    assert.ok(assessment.accepted,JSON.stringify(assessment));
    return {proposal,after:CampaignPlaySchema.shape.narrative.parse(JSON.parse(JSON.stringify(commitTurn(turn,true))))!};
  };
  for (const text of ["Lend Ada the dagger.","Lend Ada the longsword.","Lend Ada the shortbow if she agrees.",
      "Lend Ada the shortbow and run.","Lend Ben the shortbow."])
    assert.equal(propose(emptyMemory(),1,text),undefined,text);
  const request="Use Ben’s shortbow from behind the rocks to reach and hook the line.";
  const waiting=propose(emptyMemory(),0,request,"use")!;
  assert.equal(waiting.proposal.prompt.playerId,party[1].playerId);
  assert.equal(waiting.after.custody?.length ?? 0,0);
  const offer=propose(waiting.after,1,waiting.proposal.prompt.suggestions[0])!;
  assert.equal(offer.proposal.prompt.playerId,party[0].playerId);
  assert.equal(offer.after.custody?.[0].holderId,party[1].id);
  assert.equal(offer.after.actions![0].status,"deferred");
  const [accept,decline]=offer.proposal.prompt.suggestions;
  const attempt=(seat:number,text:string,quote:string)=>{
    const hero=party[seat];
    const actions=[{playerId:hero.playerId!,characterId:hero.id,text,actionId:"attempt"}];
    const memory=structuredClone(offer.after);
    submitStoryRound(plan,memory,view,party,{actions,results:[],party:true});
    return assessTurn({...t,memory,round:{actions,results:[],party:true},text:quote,question:"What next?",
      update:{outcomes:[{action:0,status:"resolved",quote}]}}).accepted;
  };
  assert.equal(attempt(0,request,"Ada uses Ben’s shortbow from behind the rocks to reach and hook the line."),false);
  assert.equal(attempt(0,"Take the shortbow from Ben if he agrees.","Ada takes the shortbow from Ben."),false);
  const stale=structuredClone(offer.after);
  stale.custody![0].permission!.recipientId=party[1].id;
  assert.equal(propose(stale,0,accept),undefined);
  const moved=structuredClone(offer.after);
  moved.custody![0].permission!.location="Elsewhere";
  assert.equal(propose(moved,0,accept),undefined);
  const audience=structuredClone(offer.after);
  audience.custody![0].permission!.witnesses=[party[1].playerId!];
  assert.equal(propose(audience,0,accept),undefined);
  const withdrawn=structuredClone(offer.after);
  assert.equal(withdrawIntent(withdrawn,party[1].playerId!,"Withdraw my action: Lend Ada the shortbow"),"loan-1");
  assert.equal(propose(withdrawn,0,accept),undefined);
  const refused=propose(structuredClone(offer.after),0,decline)!;
  assert.equal(refused.after.custody![0].holderId,party[1].id);
  assert.equal(refused.after.custody![0].permission,undefined);
  assert.equal(refused.after.actions!.find(a=>a.actionId==="loan-1")?.status,"denied");
  for (const text of [accept,"Accept the shortbow."]) {
    const {after,proposal}=propose(structuredClone(offer.after),0,text)!;
    assert.equal(after.custody![0].holderId,party[0].id);
    assert.equal(after.custody![0].ownerId,party[1].id);
    assert.equal(after.custody![0].permission,undefined);
    assert.deepEqual(proposal.prompt.suggestions,[request]);
    assert.deepEqual(after.actions!.filter(openAction).map(a=>a.actionId),["use"]);
    assert.equal(after.actions!.find(a=>a.actionId==="loan-1")?.fulfilledBy,"loan-0");
    const retry={actionId:"new",text:request,playerId:party[0].playerId!};
    submitStoryRound(plan,after,view,party,{actions:[retry],results:[],party:true});
    assert.equal(retry.actionId,"use");
  }
});

test("13 frozen adjudications preserve the entire saved narrative",()=>{
  assert.equal(new Set(fixed.turns.map(t=>t.title)).size,13);
  for (const {title} of fixed.turns) verifyReplay(snapshot(title));
});

test("DM lookup restricts history to shared receipts and never exposes authored solutions",()=>{
  const t=snapshot("opening").before;
  const seats=t.party.map(h=>h.playerId!);
  assert.ok(seats.length>1);
  const memory=emptyMemory();
  memory.relationships=[
    {npc:0,facet:"location",areaId:"secret",quote:"Secret departure.",witnesses:seats.slice(1)},
    {npc:0,facet:"promise",quote:"Secret arrangement.",witnesses:seats.slice(1)},
    {npc:1,facet:"promise",quote:"A shared promise.",witnesses:seats},
  ];
  const input={...t,memory,here:t.view.areaId!,settled:new Set<number>()};
  const guide=dmGuide(input)!;
  assert.deepEqual(guide.lookup.promises,["A shared promise."]);
  assert.doesNotMatch(JSON.stringify(guide),/secret|solution/i);
  assert.equal(dmGuide({...input,round:{...t.round,party:false}}),undefined);
  assert.equal(dmGuide({...input,party:[]}),undefined);
  assert.equal(dmGuide({...input,plan:{...t.plan,length:"long"}}),undefined);
});

test("option terms belong to the visible index and each selected approach keeps its own failure",()=>{
  const t=snapshot("opening").before;
  const text="Approach the recessed doorway along the warehouse wall, stepping around the cargo line.";
  const check={skill:"stealth" as const,dc:15,reason:"Approach the doorway without drawing attention."};
  const menu={suggestions:[text,text],suggestionChecks:[null,check],suggestionAudiences:[["other"],null]};
  const actions=t.party.map((h,i)=>({actionId:`walk-${i}`,characterId:h.id,playerId:h.playerId!,text,
    ...selectedTerms(menu,h.playerId!,text)!}));
  assert.equal(actions[0].suggestionIndex,1);
  assert.equal(selectedTerms(menu,"other",text),undefined);
  assert.equal(selectedTerms(menu,"other",text,0)?.plannedCheck,null);
  assert.equal(selectedTerms(menu,actions[0].playerId,text,0),undefined);
  assert.equal(selectedTerms(menu,actions[0].playerId,text+" Then steal the cargo."),undefined);
  const results=actions.map(a=>({playerId:a.playerId,skill:check.skill,success:false,challengeId:null,summary:"Stealth failed."}));
  const turn={plan:t.plan,area:t.plan.areas.find(a=>a.id===t.view.areaId)!,party:t.party,memory:emptyMemory(),
    actions,results,settled:new Set<number>(),puzzleScene:false,battleWon:false};
  for (const [i,a] of actions.entries())
    assert.deepEqual(localProposal({...turn,results:results.slice(0,i)}),{kind:"check",check:{characterId:a.characterId,...check}});
  const proposal=localProposal(turn);
  assert.ok(proposal?.kind==="decision");
  const round={actions,party:true,results};
  const replay={...t,round,memory:turn.memory,text:proposal.text,question:proposal.prompt.question,update:proposal.prompt.story};
  assert.ok(assessTurn(replay).accepted);
  assert.deepEqual(commitTurn(replay,true).actions?.map(a=>a.status),["failure","failure"]);
  assert.equal(localProposal({...turn,results:[results[0],{...results[1],success:true}]}),undefined);
  assert.equal(localProposal({...turn,actions:actions.map(a=>({...a,suggestionIndex:undefined}))}),undefined);
  assert.equal(localProposal({...turn,results:results.map(r=>({...r,challengeId:"authored"}))}),undefined);
});

test("local planning stages only the missing hero's roll and never writes to the saved round",()=>{
  const t=snapshot("opening").before;
  const check={skill:"investigation" as const,dc:13,reason:"Inspect the door"};
  const actions=t.party.map((h,i)=>({actionId:`inspect-${i}`,characterId:h.id,playerId:h.playerId!,
    text:"Inspect the door",plannedCheck:check}));
  const results=[{playerId:actions[0].playerId,skill:check.skill,success:true,summary:"Recorded"}];
  const turn={plan:t.plan,area:t.plan.areas.find(a=>a.id===t.view.areaId)!,party:t.party,memory:emptyMemory(),
    actions,results,settled:new Set<number>(),puzzleScene:false,battleWon:false};
  const original=structuredClone(turn);
  const preview=dmGuide({...turn,here:turn.area.id,canCheck:true,round:{actions,results,party:true}})!;
  assert.equal(preview.snapshot.checks?.[0].binding,"unbound");
  assert.equal(preview.snapshot.checks?.[0].check,undefined);
  assert.deepEqual(preview.snapshot.checks?.[1].check,check);
  assert.deepEqual(localProposal(turn),{kind:"check",check:{characterId:actions[1].characterId,...check}});
  assert.deepEqual(turn,original);
  const invalid=structuredClone(turn);
  invalid.actions[1].characterId=actions[0].characterId;
  assert.equal(localProposal(invalid),undefined);
  const adjudication=storyAdjudication({...t,round:{actions,results,party:true},memory:turn.memory,allowInspection:true});
  const next=adjudication.decision({question:"Where do you go?",suggestions:[],playerId:null},
    {text:"",previous:"",clarify:true,guide:true});
  assert.ok(!next.ok && /outstanding planned skill check/.test(next.error));
});

test("one decision boundary binds the owner and checks each recipient's suggestions",()=>{
  const t=snapshot("opening").before;
  const [a,b]=t.view.witnesses;
  const round={...t.round,actions:[t.round.actions[0]]};
  const turn=storyAdjudication({...t,round,allowInspection:true});
  const draft={text:"",previous:"",clarify:true,guide:true};
  const shared={playerId:null,question:"Did you mean the ferry?",suggestions:["Inspect the ferry"]};
  const owner=turn.decision(shared,draft);
  assert.ok(owner.ok);
  assert.equal(owner.input.playerId,a);
  assert.equal(shared.playerId,null);
  assert.deepEqual([...owner.addressed.keys()],[a]);
  const scoped=turn.decision({...shared,question:"Where do you look?",suggestions:["Read the note","Search the yard"],
    suggestionAudiences:[[b],null]},draft);
  assert.ok(scoped.ok);
  assert.doesNotMatch(scoped.addressed.get(a)!,/note/);
  assert.match(scoped.addressed.get(b)!,/note/);
});

test("a completed inspection leaves fresh options without changing restricted menus or explicit retries",()=>{
  const t=snapshot("opening").before;
  const hero=t.party[0];
  const action={actionId:"lamp",playerId:hero.playerId!,characterId:hero.id,text:"Examine the brass lamp."};
  const turn=storyAdjudication({...t,round:{actions:[action],results:[],party:true},allowInspection:true});
  const text="Ada examines the brass lamp and finds a hairline crack in its base.";
  const draft={text,story:{outcomes:[{action:0,status:"resolved" as const,quote:text}]},previous:"",clarify:true,guide:true};
  const menu={playerId:null,question:"Where do you look next?",suggestions:["Inspect the brass lamp","Read the ledger"],suggestionChecks:[null,null]};
  const result=turn.decision(menu,draft);
  assert.ok(result.ok);
  assert.deepEqual(result.input.suggestions,["Read the ledger"]);
  assert.deepEqual(result.input.suggestionChecks,[null]);
  for (const original of [{...menu,question:"Do you look again?"},{...menu,suggestionAudiences:[[hero.playerId!],null]},
    {...menu,suggestions:[menu.suggestions[0]],suggestionChecks:[null]},{...menu,playerId:hero.playerId!}]) {
    const retained=turn.decision(original,draft);
    assert.ok(retained.ok);
    assert.deepEqual(retained.input,original);
  }
});

test("repeated deferrals preserve the player's choice without suggesting a puzzle setting",()=>{
  const t=snapshot("opening").before;
  const [owner,other]=t.view.witnesses;
  const intent="Press the middle key";
  const memory=emptyMemory();
  memory.actions=[{actionId:"key",playerId:owner,intent,location:t.view.location,status:"deferred",
    repeatedDeferral:true,witnesses:t.view.witnesses}];
  const round={actions:[{actionId:"key",playerId:owner,text:intent}],results:[],party:true};
  const prompt={question:"What next?",playerId:null,suggestions:[]};
  const recover=(options={})=>recoverAfterRound(t.plan,memory,t.party,t.view.witnesses,round,undefined,{...prompt,...options});
  const follow=recover()!;
  assert.equal(follow.playerId,owner);
  assert.doesNotMatch(JSON.stringify(follow),/middle/i);
  assert.equal(recover({timed:true}),undefined);
  assert.equal(recover({playerId:other}),undefined);
  assert.equal(recover({responders:[other]}),undefined);
  assert.equal(recover({suggestionAudiences:[[other]]}),undefined);
  assert.equal(withdrawIntent(memory,other,follow.suggestions[0]),undefined);
  assert.equal(withdrawIntent(memory,owner,follow.suggestions[0]),"key");
  assert.equal(recover(),undefined);
});

test("a failed physical check survives a discarded draft and finishes without cover or another roll",()=>{
  const t=snapshot("opening").before;
  t.memory=emptyMemory();
  const action={actionId:"clear",playerId:"player-2",text:"Clear the loose stone along the wall to prepare a sheltered approach.",
    plannedCheck:{skill:"athletics" as const,dc:10,reason:"Clear the loose stone."}};
  t.round={actions:[action],results:[],party:true};
  submitStoryRound(t.plan,t.memory,t.view,t.party,t.round);
  const roll={playerId:action.playerId,skill:"athletics" as const,summary:"Recorded failure",success:false,challengeId:null};
  t.round.results.push(roll);
  t.memory=CampaignPlaySchema.shape.narrative.parse(JSON.parse(JSON.stringify(commitTurn(t,false))))!;
  assert.equal(t.memory.actions![0].check,roll.summary);
  assert.throws(()=>submitStoryRound(t.plan,t.memory,t.view,t.party,t.round));
  const compile=(result:SkillCheckRound["results"][number])=>recordedOutcomes(t.plan,"inn",{actions:[action],results:[result]},["Ben"]);
  assert.equal(compile({...roll,success:true}),undefined);
  assert.equal(compile({...roll,playerId:"player-1"}),undefined);
  assert.equal(compile({...roll,challengeId:"check:2:0"}),undefined);
  const {outcomes}=compile(roll)!;
  t.text=outcomes[0].quote;
  t.update={outcomes};
  t.question="How do you approach the wall now?";
  assert.equal(assessTurn(t).accepted,true);
  const after=commitTurn(t,true);
  assert.equal(after.actions!.length,1);
  assert.equal(after.actions![0].status,"failure");
  assert.equal(after.actions![0].check,roll.summary);
  assert.ok(!after.benefits?.length);
});

test("a checked approach and fastening persist together for witnesses only",()=>{
  const t=snapshot("opening").before;
  const hero=t.party[0];
  const action={actionId:"sail",characterId:hero.id,playerId:hero.playerId!,suggestionIndex:0,
    text:"Approach from behind and brace the mast against the rail.",
    plannedCheck:{skill:"athletics" as const,dc:13,reason:"Brace the mast."}};
  const roll={playerId:action.playerId,skill:"athletics" as const,summary:"Athletics success",success:true,challengeId:null};
  const round={party:true,actions:[action],results:[roll]};
  const memory=emptyMemory();
  submitStoryRound(t.plan,memory,t.view,t.party,{...round,results:[]});
  const turn={...round,plan:t.plan,party:t.party,memory,area:t.plan.areas.find(a=>a.id===t.view.areaId)!,
    settled:new Set<number>(),battleWon:false,puzzleScene:false};
  const proposal=localProposal(turn);
  assert.ok(proposal?.kind==="decision");
  const replay={...t,round,memory,text:proposal.text,question:proposal.prompt.question,update:proposal.prompt.story};
  assert.ok(assessTurn(replay).accepted);
  const saved=CampaignPlaySchema.shape.narrative.parse(JSON.parse(JSON.stringify(commitTurn(replay,true))))!;
  assert.deepEqual(saved.actions![0].steps?.map(s=>s.done),[true,true]);
  assert.equal(saved.actions![0].check,roll.summary);
  assert.ok(recallScene(saved,t.view).scene?.facts.includes(proposal.text));
  assert.equal(recallScene(saved,{...t.view,witnesses:["visitor"]}).scene,undefined);
  assert.ok(!saved.benefits?.length && !saved.custody?.length);
  assert.equal(localProposal({...turn,memory:saved}),undefined);
  assert.equal(localProposal({...turn,actions:[{...action,text:action.text.replace("rail","cabin")}]}),undefined);
  for(const text of [action.text.replace("rail","rail if safe"),action.text+" Take the rope."]) {
    const actions=[{...action,text}];
    const altered=emptyMemory();
    submitStoryRound(t.plan,altered,t.view,t.party,{actions,results:[],party:true});
    assert.equal(localProposal({...turn,actions,memory:altered}),undefined);
  }
  assert.equal(localProposal({...turn,results:[{...roll,playerId:"other"}]}),undefined);
  assert.equal(localProposal({...turn,results:[{...roll,challengeId:"check:2:1"}]}),undefined);
  assert.equal(localProposal({...turn,actions:[{...action,suggestionIndex:undefined}]}),undefined);
  const wrong=proposal.text.replace("the rail","the cabin");
  assert.ok(!assessTurn({...replay,text:wrong,update:{outcomes:[{action:0,status:"success",quote:wrong}]}}).accepted);
});

test("a successful approach can name the object once and brace it in the same sentence",()=>{
  const t=snapshot("opening").before;
  const hero=t.party[0];
  const submit=(text:string,quote:string,success=true)=>{
    const action={actionId:"shore",characterId:hero.id,playerId:hero.playerId!,text,
      plannedCheck:{skill:"athletics" as const,dc:14,reason:"Brace the loose mast."}};
    const roll={playerId:action.playerId,skill:"athletics" as const,summary:"Athletics",success,challengeId:null};
    const memory=emptyMemory();
    submitStoryRound(t.plan,memory,t.view,t.party,{actions:[action],party:true,results:[]});
    return assessTurn({...t,memory,round:{actions:[action],results:[roll],party:true},text:quote,
      question:"What do you do next?",update:{outcomes:[{action:0,status:"success",quote}]}}).accepted;
  };
  const request="Approach from behind and brace the loose mast.";
  const result=`${hero.name} approaches the loose mast from behind and braces it`;
  assert.equal(submit(request,result+" above the deck. The mast holds firm."),true);
  const impact=result+". The wood settles; even a heavy impact against the deck will no longer bring it down.";
  assert.equal(submit(`${hero.name} approaches from behind and braces the loose mast.`,impact),true);
  assert.equal(submit(request,impact,false),false);
  for (const wrong of [result.replace("mast","boom")+".",result.replace("behind","below")+".",
      result.replace("braces it","braces the rail")+".",result+". The mast comes loose.",
      impact.replace("no longer ",""),result.replace(hero.name,"Someone")+"."])
    assert.equal(submit(request,wrong),false,wrong);
});

test("a failed custom fastening records only the failed attempt",()=>{
  const t=snapshot("opening").before;
  const action={actionId:"mast",playerId:t.party[0].playerId!,text:"Secure the cracked mast."};
  const roll={playerId:action.playerId,skill:"athletics" as const,summary:"Athletics failure",success:false,challengeId:null};
  const compile=(a:SkillCheckRound["actions"][number])=>recordedOutcomes(t.plan,t.view.areaId!,{actions:[a],results:[roll]},["Ada"]);
  assert.deepEqual(compile(action),{outcomes:[{action:0,status:"failure",quote:"Ada cannot secure the cracked mast."}],effects:[]});
  assert.equal(compile({...action,plannedCheck:null}),undefined);
  assert.equal(compile({...action,text:"Secure the mast and take the rope."}),undefined);
  assert.equal(compile({...action,text:"Secure the mast using the last rope."}),undefined);
  const text="Brace the cracked mast from behind the raised deck.";
  const area=t.plan.areas.find(a=>a.id===t.view.areaId)!;
  const actions=[{...action,text,characterId:t.party[0].id}];
  const proposal=localProposal({plan:t.plan,area,party:t.party,memory:emptyMemory(),actions,results:[roll],
    settled:new Set(),battleWon:false,puzzleScene:false});
  assert.ok(proposal?.kind==="decision");
  assert.equal(proposal.text,"Ada cannot brace the cracked mast from behind the raised deck.");
  assert.equal(proposal.prompt.suggestions[0],"Examine the cracked mast");
  assert.equal(proposal.prompt.story.outcomes?.[0].status,"failure");
  for (const extra of [" using rope"," and retrieve it"," if safe"," from the rigging"])
    assert.equal(compile({...action,text:text.slice(0,-1)+extra}),undefined);
});

test("a narrated failed check leaves a simultaneous unanswered question with its speaker",()=>{
  const t=snapshot("opening").before;
  t.memory=emptyMemory();
  const [walker,speaker]=t.party;
  const actions=[{actionId:"walk",playerId:walker.playerId!,characterId:walker.id,text:"Approach the barricade.",
    plannedCheck:{skill:"stealth" as const,dc:15,reason:"Approach the barricade."}},
    {actionId:"ask",playerId:speaker.playerId!,characterId:speaker.id,text:"Ask the guards about the road.",plannedCheck:null}];
  const roll={playerId:walker.playerId!,skill:"stealth" as const,success:false,summary:"Stealth failed."};
  t.round={actions,party:true,results:[]};
  submitStoryRound(t.plan,t.memory,t.view,t.party,t.round);
  t.round.results.push(roll);
  const first=`${walker.name} cannot approach the barricade unseen.`;
  const second=`${speaker.name} asks the guards about the road. The question remains unanswered.`;
  t.text=`${first}\n\n${second}`;
  const recover=()=>interruptedExchange(t.memory,t.view.location,t.party,actions,[roll],t.text);
  const decision=recover()!;
  assert.equal(decision.playerId,speaker.playerId);
  t.question=decision.question;
  t.update=decision.story;
  assert.equal(assessTurn(t).accepted,true);
  assert.deepEqual(commitTurn(t,true).actions?.filter(openAction).map(a=>a.actionId),["ask"]);
  roll.success=true;
  assert.equal(recover(),undefined);
  roll.success=false;
  t.text=`${second}\n\n${first}`;
  assert.equal(recover(),undefined);
  t.text=`${first}\n\n${second.replace("unanswered","answered")}`;
  assert.equal(recover(),undefined);
});

test("a visible negative finding on a caught object answers a search for clues",()=>{
  const t=snapshot("opening").before;
  t.memory=emptyMemory();
  const [a,b]=t.party;
  const actions=[{actionId:"walk",playerId:a.playerId!,characterId:a.id,text:"Follow the tracks uphill."},
    {actionId:"look",playerId:b.playerId!,characterId:b.id,text:"Catch and inspect a rolling bottle for clues."}];
  t.round={actions,party:true,results:[]};
  submitStoryRound(t.plan,t.memory,t.view,t.party,t.round);
  t.round.results.push({playerId:b.playerId!,skill:"sleightOfHand",success:true,summary:"Successful catch."});
  t.question="Do you follow the tracks or ask the guards?";
  const testFinding=(detail:string)=>{
    const first=`${a.name} follows the tracks uphill.`;
    const last=`${b.name} catches a rolling bottle. ${detail}`;
    t.text=`${first}\n\n${last}`;
    t.update={outcomes:[{action:0,quote:first,status:"resolved"},{action:1,quote:last,status:"success"}]};
    return assessTurn(t);
  };
  const verdict=testFinding("Its glass is shiny, but it gives no clear indication of who dropped it.");
  assert.ok(verdict.accepted,JSON.stringify(verdict));
  assert.equal(testFinding("Its glass is shiny.").accepted,false);
  assert.equal(testFinding("The door is shiny, but it gives no clear indication of who dropped it.").accepted,false);
  assert.equal(testFinding("Its glass is shiny, but it might hold a clue.").accepted,false);
});

test("a checked catch and inspection survives an unanswered second inspection",()=>{
  const t=snapshot("opening").before;
  t.memory=emptyMemory();
  const [a,b]=t.party;
  const actions=[{actionId:"catch",playerId:a.playerId!,characterId:a.id,text:"Catch and inspect a rolling bottle."},
    {actionId:"look",playerId:b.playerId!,characterId:b.id,text:"Inspect the bottles for a mark."}];
  const roll={playerId:a.playerId!,skill:"sleightOfHand" as const,success:true,summary:"Sleight of Hand succeeded."};
  t.round={actions,party:true,results:[]};
  submitStoryRound(t.plan,t.memory,t.view,t.party,t.round);
  t.round.results.push(roll);
  const prefix=`${a.name} catches a rolling bottle.`;
  const first=`${prefix} She inspects its glass and finds a crack.`;
  const second=`${b.name}’s inspection of the bottles is still to be resolved.`;
  t.text=`${first}\n\n${second}`;
  const recover=()=>interruptedExchange(t.memory,t.view.location,t.party,actions,[roll],t.text);
  const decision=recover()!;
  assert.equal(decision.playerId,b.playerId);
  assert.equal(decision.suggestions[0],actions[1].text);
  t.question=decision.question;
  t.update=decision.story;
  assert.equal(assessTurn(t).accepted,true);
  const saved=commitTurn(t,true);
  assert.deepEqual(saved.actions?.filter(openAction).map(a=>a.actionId),["look"]);
  assert.equal(saved.actions?.find(a=>a.actionId==="catch")?.check,roll.summary);
  const evidence=expandEvidence({outcomes:[{action:0,status:"success",quote:prefix}]},t.text,
    actions.map((x,i)=>({name:t.party[i].name,text:x.text})));
  assert.equal(evidence?.outcomes?.[0].quote,first);
  t.text=`${prefix}\n\n${second}`;
  assert.equal(recover(),undefined);
  t.text=`${first.replace("its glass","the door")}\n\n${second}`;
  assert.equal(recover(),undefined);
  t.text=`${first.replace("She inspects","The merchant inspects")}\n\n${second}`;
  assert.equal(recover(),undefined);
  t.text=`${first}\n\n${second.replace("bottles","doors")}`;
  assert.equal(recover(),undefined);
  t.text=`${first}\n\n${second}`;
  roll.success=false;
  assert.equal(recover(),undefined);
});

test("a rejected simultaneous draft can ask one owner while preserving both unresolved requests",()=>{
  const t=snapshot("opening").before;
  t.memory=emptyMemory();
  const actions=t.party.map((h,i)=>({playerId:h.playerId!,characterId:h.id,actionId:`draft-${i}`,
    text:i ? "Inspect the prints beside the path." : "Ask Mara where she saw the boat."}));
  t.round={actions,party:true,results:[]};
  submitStoryRound(t.plan,t.memory,t.view,t.party,t.round);
  const recover=()=>unansweredRound(t.memory,t.view.location,t.party,actions);
  const batch=recover()!;
  t.text=batch.text;
  t.update=batch.prompt.story;
  t.question=batch.prompt.question;
  assert.equal(assessTurn(t).accepted,true);
  assert.equal(batch.prompt.playerId,actions[0].playerId);
  const after=commitTurn(t,true);
  assert.deepEqual(after.actions?.filter(openAction).map(a=>a.actionId),actions.map(a=>a.actionId));
  t.memory.actions![1].check="Recorded";
  assert.equal(recover(),undefined);
  delete t.memory.actions![1].check;
  t.memory.actions![1].witnesses=[actions[1].playerId];
  assert.equal(recover(),undefined);
});

test("verbatim retries share one unfinished request even when the instructions cannot be interpreted",()=>{
  const t=snapshot("opening").before;
  const {plan,view,party}=t;
  const [owner,other]=view.witnesses;
  const text="Signal the ferryman if the fog lifts, then wait for his reply.";
  t.memory=emptyMemory();
  for(let n=0;n<11;n++) {
    const action={actionId:`fog-${n}`,playerId:owner,text};
    t.round={actions:[action],party:true,results:[]};
    submitStoryRound(plan,t.memory,view,party,t.round);
    assert.equal(action.actionId,"fog-0");
    const quote=`The signal remains unconfirmed (attempt ${n+1}).`;
    trackActions(t.memory,view.location,t.round,[{action:0,status:"deferred",quote}],undefined,false,false,view.witnesses);
    t.memory=CampaignPlaySchema.shape.narrative.parse(JSON.parse(JSON.stringify(t.memory)))!;
    assert.equal(t.memory.actions?.length,1);
    assert.equal(t.memory.actions![0].evidence,quote);
    assert.equal(t.memory.actions![0].status,"deferred");
    assert.equal(!!t.memory.actions![0].repeatedDeferral,n>0);
  }
  const retry=(request=text,playerId=owner,witnesses=view.witnesses,memory=structuredClone(t.memory))=>{
    const action={actionId:"fresh",playerId,text:request};
    submitStoryRound(plan,memory,{...view,witnesses},party,{actions:[action],party:true,results:[]});
    return action.actionId;
  };
  assert.equal(retry(text,owner,[...view.witnesses].reverse()),"fog-0");
  assert.equal(retry(text,other),"fresh");
  assert.equal(retry(text,owner,[owner]),"fresh");
  assert.equal(retry(text.replace("fog lifts","tide turns")),"fresh");
  for (const change of [{check:"Recorded"},{status:"pending-effect" as const},{pendingCommand:"Pay the pilot"},
    {status:"resolved" as const},{conflict:"signal"},{steps:[{text:"Signal",done:true}]},
    {proposedJourney:{npc:0,from:"inn",to:"dock"}},{controlSnapshot:"0".repeat(64)}]) {
    const memory=structuredClone(t.memory);
    Object.assign(memory.actions![0],change);
    assert.equal(retry(text,owner,view.witnesses,memory),"fresh");
  }
  const follow=recoveryDecision(t.memory,view.witnesses,[owner],false,["fog-0"])!;
  assert.equal(follow.suggestions.length,1);
  assert.equal(withdrawIntent(t.memory,owner,follow.suggestions[0]),"fog-0");
  assert.equal(retry(),"fresh");
});

test("old duplicate requests can be withdrawn together only with explicit unchanged consent",()=>{
  const t=snapshot("opening").before;
  const {plan,party,view}=t;
  const owner=party[0].playerId!,other=party[1].playerId!;
  const text="Place the peg in the left socket and preview the glass strip.";
  const memory=emptyMemory();
  for(let i=0;i<3;i++) trackActions(memory,view.location,{party:true,results:[],actions:[{playerId:owner,text,actionId:`old-${i}`}]},
    [{action:0,status:"deferred",quote:`The preview remains unconfirmed (${i}).`}],undefined,false,false,view.witnesses);
  const original=memory.actions![0];
  memory.actions!.push({...original,actionId:"unheard",witnesses:[owner]},
    {...original,actionId:"other",playerId:other},{...original,actionId:"rolled",check:"Recorded failure"},
    {...original,actionId:"different",intent:text.replace("left","middle")},
    {...original,actionId:"changed",controlSnapshot:"0".repeat(64)});
  const saved=CampaignPlaySchema.shape.narrative.parse(JSON.parse(JSON.stringify(memory)))!;
  saved.scenes=[{location:view.location,witnesses:[owner],facts:[],recent:[],deferred:[text]}];
  const prompt=pendingDecision(saved,view.witnesses,[owner])!;
  const [single,all]=prompt.suggestions;
  assert.match(all,/all 3 identical requests/);
  assert.doesNotMatch(JSON.stringify(prompt),/left|middle/);
  assert.equal(withdrawIntent(saved,other,all,view.witnesses),undefined);
  assert.equal(withdrawIntent(saved,owner,all,[owner]),undefined);
  const stale=structuredClone(saved);
  assert.equal(withdrawIntent(stale,owner,single),original.actionId);
  assert.equal(withdrawIntent(stale,owner,all,view.witnesses),undefined);
  assert.equal(stale.actions!.filter(openAction).length,7);
  const changed=structuredClone(saved);
  changed.actions![1].actionId="replacement";
  assert.equal(withdrawIntent(changed,owner,all,view.witnesses),undefined);
  const actions=[{playerId:owner,actionId:"cancel",characterId:party[0].id,text:all}];
  const round={actions,party:true,results:[]};
  submitStoryRound(plan,saved,view,party,round);
  const area=plan.areas.find(a=>a.id===view.areaId)!;
  const proposal=localProposal({...round,plan,memory:saved,party,area,settled:new Set(),puzzleScene:false,battleWon:false});
  assert.ok(proposal?.kind==="decision");
  assert.match(proposal.text,/withdraws all 3 copies/);
  assert.equal(saved.actions!.filter(a=>a.status==="abandoned").length,0);
  const turn={...t,memory:saved,round,text:proposal.text,question:proposal.prompt.question,update:proposal.prompt.story};
  assert.ok(assessTurn(turn).accepted);
  const after=commitTurn(turn,true);
  assert.deepEqual(after.actions?.filter(openAction).map(a=>a.actionId),["unheard","other","rolled","different","changed"]);
  assert.equal(after.actions?.filter(a=>a.status==="abandoned" && a.evidence?.startsWith("The preview")).length,3);
  assert.deepEqual(after.scenes.find(s=>s.witnesses.length===1)?.deferred,[text]);
  assert.equal(withdrawIntent(after,owner,all,view.witnesses),undefined);
});

test("a clarification can be withdrawn by its owner without recommending the submitted settings",()=>{
  const t=snapshot("opening").before;
  const action={actionId:"choice",playerId:"player-1",text:"Set the station to elm in the middle socket and oak in the right socket."};
  t.memory=emptyMemory();
  submitStoryRound(t.plan,t.memory,t.view,t.party,{actions:[action],results:[],party:true});
  const prompt=clarificationDecision(t.memory,t.view.location,t.view.witnesses,[action],["Ada"])!;
  assert.doesNotMatch(JSON.stringify(prompt),/middle|right|elm|oak/i);
  assert.equal(withdrawIntent(t.memory,"player-2",prompt.suggestions[0]),undefined);
  assert.equal(withdrawIntent(t.memory,"player-1",prompt.suggestions[0]),action.actionId);
});

test("a named handle uses the saved setting, requires a physical receipt and commits exactly once",()=>{
  const t=snapshot("opening").before;
  const puzzle=compileKeyBank({areaId:"inn",title:"The Casting Station",device:"sockets",reasoning:"allocation",
    target:"intake",other:"vent",third:"drain",purpose:"fill the reservoir",result:"The water climbs to the brass rim.",
    bypass:"Use the spare tank",cost:"The last tank of clean water empties."},true);
  const preparation=t.plan.preparation!;
  preparation.puzzles=[puzzle];
  t.plan.oneOffRoute=[{kind:"puzzle",index:0}];
  t.memory=emptyMemory();
  const stage=(id:string,text:string)=>{
    t.round={party:true,results:[],actions:[{actionId:id,playerId:"player-1",text}]};
    return storyAdjudication({...t,allowInspection:true}).prepare();
  };
  const play=(move:NonNullable<ReturnType<typeof stage>>)=>{
    const text=preparedPassage(puzzle,move,"Ada")!;
    assert.ok(text);
    const proposed={outcomes:[{action:0,status:"resolved" as const,quote:text}]};
    assert.ok(!assessTurn({...t,text,update:proposed}).accepted);
    assert.equal(bindDecision("Ada pauses.",move,undefined,proposed).ok,false);
    assert.equal(bindDecision(text,move,undefined,{...proposed,puzzle:{...move,index:1}}).ok,false);
    const result=bindDecision(text,move,undefined,proposed);
    assert.ok(result.ok && result.story);
    const turn={...t,text,update:result.story,question:"What do you do at the station?"};
    const verdict=assessTurn(turn);
    assert.ok(verdict.accepted,JSON.stringify(verdict));
    t.memory=CampaignPlaySchema.shape.narrative.parse(JSON.parse(JSON.stringify(commitTurn(turn,true))))!;
  };
  play(stage("preview",puzzle.mechanics.steps![0])!);
  const before=structuredClone(t.memory);
  const move=stage("pull","Pull the station handle.")!;
  assert.equal(move.kind,"solved");
  assert.deepEqual(move,stage("pull","Pull the handle."));
  for (const request of ["Pull the station handle if it is safe.","Should I pull the station handle?",
    "Do not pull the station handle.","Pull the other station handle."])
    assert.equal(stage("pull",request),undefined);
  preparation.puzzles.push({...puzzle,title:"The Cooling Station"});
  assert.equal(stage("pull","Pull the station handle."),undefined);
  assert.deepEqual(stage("pull","Pull the casting station handle."),move);
  preparation.puzzles.pop();
  assert.deepEqual(t.memory,before);
  play(stage("pull","Pull the station handle.")!);
  assert.equal(t.memory.mechanisms?.[0].outcome,"solved");
  assert.equal(stage("pull","Pull the station handle."),undefined);
  assert.equal(stage("again","Pull the handle."),undefined);
});

test("a correction keeps the other seat's receipt and cannot give one action two outcomes",()=>{
  const t=snapshot("opening").before;
  const [first,second]=t.update.outcomes!;
  const amended={...first,quote:"Ada asks again."};
  const prior=structuredClone(t.update);
  const incoming={outcomes:[amended]};
  const bound=bindDecision(t.text,undefined,t.update,incoming);
  assert.ok(bound.ok);
  assert.deepEqual(bound.story?.outcomes,[second,amended]);
  assert.deepEqual(t.update,prior);
  assert.deepEqual(incoming.outcomes,[amended]);
  const turn=storyAdjudication({...t,allowInspection:true});
  const original=structuredClone(t.memory);
  commitTurn(t,false);
  assert.deepEqual(t.memory,original);
  commitTurn(t,true);
  assert.deepEqual(t.memory,original);
  const duplicates=mergeOutcomes([second],[first,amended]);
  assert.match(turn.assess(t.text,{outcomes:duplicates}).error!,/exactly one outcome/);
  assert.equal(turn.assess(t.text,t.update).error,null);
  assert.deepEqual(turn.missing(t.text,t.update),[]);
});

test("shared menus split unsupported lifts before display and preserve checked or private terms",()=>{
  const t=snapshot("opening").before;
  const area=t.plan.areas.find(a=>a.id===t.view.areaId)!;
  const label="Raise the tent flap and examine the tracks.";
  const turn=storyAdjudication({...t,memory:emptyMemory(),round:undefined,allowInspection:true});
  const prompt={playerId:null,question:"Where do you look?",suggestions:[label,"Check the camp"],suggestionChecks:[null,null]};
  const draft={text:"An awning flutters in the wind.",guide:true,previous:"",clarify:true};
  const result=turn.decision(prompt,draft);
  assert.ok(result.ok);
  assert.equal(result.input.suggestions[0],"Raise the tent flap");
  assert.match(result.addressed.get(t.view.witnesses[0])!,/Raise the tent flap Check the camp/);
  const checked=turn.decision({...prompt,suggestionChecks:[{skill:"athletics",dc:12,reason:"Lift the heavy flap"},null]},draft);
  assert.ok(checked.ok && checked.input.suggestions[0]===label);
  const personal=turn.decision({...prompt,playerId:t.view.witnesses[0]},draft);
  assert.ok(personal.ok && personal.input.suggestions[0]===label);
  const conditional=turn.decision({...prompt,suggestions:[label+" Only if the ranger agrees."]},draft);
  assert.ok(conditional.ok && conditional.input.suggestions[0].endsWith("agrees."));
});

test("shared narration tolerates apostrophe typography but preserves separate checks and targets",()=>{
  const actions=[{playerId:"a",text:"Lift the boat’s loose hatch."},{playerId:"b",text:"Lift the boat's loose hatch"}];
  assert.ok(sharedRequest(actions,[]));
  assert.equal(sharedRequest(actions,[{playerId:"a",summary:"Failed",success:false}]),false);
  assert.equal(sharedRequest([actions[0],actions[0]],[]),false);
  for (const text of ["Lift the boat's loose hatch?","Lift the boat's aft hatch","Lift the boat's loose hatch if safe"])
    assert.equal(sharedRequest([actions[0],{playerId:"b",text}],[]),false);
  const joint=(text:string,other=text)=>sharedRequest([{playerId:"a",text},{playerId:"b",text:other}],[],"The Outer Dock");
  assert.ok(joint("Look closely at the cracked hull."));
  const view="Look through the cabin window at the sail and the wheel.";
  const search="Look near the landing for the silver dust.";
  assert.ok(joint(view) && joint(search));
  assert.ok(!joint(view,view.replace("window","door")));
  assert.ok(!joint("Look through the cabin window at the sail and take the wheel."));
  assert.ok(!joint("Look near the landing for the silver dust if safe."));
  const sight=`Ada and Ben ${view.toLowerCase()} The sail blocks the wheel.`;
  assert.ok(inspectionResult(view,sight));
  assert.ok(!inspectionResult(view,sight.replace("blocks the wheel","blocks the hatch")));
  assert.ok(inspectionResult(search,`Ada and Ben ${search.toLowerCase()} Silver dust glitters beside the landing.`));
  assert.ok(!inspectionResult(search,`Ada and Ben ${search.toLowerCase()} Silver dust glitters beside the tower.`));
  assert.ok(joint("Go to Mara by the dock and ask about the tide."));
  assert.ok(joint("Go to the workshop entrance and inspect the brass latch."));
  assert.ok(!joint("Go to the workshop entrance and inspect the latch and turn it."));
  assert.ok(!joint("Go to the workshop entrance and inspect the latch if safe."));
  assert.ok(!joint("Go to Mara by the dock and ask about the tide and take the boat."));
  assert.ok(joint("Show the split seam to the others."));
  assert.ok(!joint("Show my map to the others."));
  assert.ok(!joint("Look closely at the cracked hull if safe."));
  const look="Examine the rope and shreds of cloth";
  assert.ok(joint(look,`${look} at the outer dock.`));
  assert.ok(joint(`${look} at Outer Dock.`,look));
  assert.ok(!joint(look,`${look} at the inner dock.`));
  assert.ok(!joint(look,`${look} and the mast at the outer dock.`));
  assert.ok(!joint("Lift the rope","Lift the rope at the outer dock."));
});

test("two heroes inspect an exterior and lift its part once, with independent authored evidence",()=>{
  const t=snapshot("opening").before;
  const {plan,view,party}=t;
  const area=plan.areas.find(a=>a.id===view.areaId)!;
  const first="Examine the fishing boat";
  const text=`${first} and lift its loose hatch.`;
  const boat={kind:"test" as const,commands:[first],subjects:["fishing boat"],
    finding:"Salt crusts the gunwale.",question:"Where do you look?",suggestions:["Inspect the oars"]};
  const hatch={...boat,commands:["Lift the fishing boat’s loose hatch"],subjects:["fishing boat’s loose hatch"],
    finding:"A coil of wet rope appears below.",suggestions:[first,"Examine the rope"]};
  area.observations=[boat,hatch];
  const actions=party.map((h,i)=>({actionId:`boat-${i}`,text,playerId:h.playerId!,characterId:h.id}));
  const round:SkillCheckRound={actions,party:true,results:[]};
  const memory=emptyMemory();
  submitStoryRound(plan,memory,view,party,round);
  const attempt=()=>localProposal({area,plan,party,memory,actions,results:[],settled:new Set(),battleWon:false,puzzleScene:false});
  const proposal=attempt();
  assert.ok(proposal?.kind==="decision");
  assert.equal(proposal.text,`Ada and Ben examine the fishing boat and lift its loose hatch. ${boat.finding} ${hatch.finding}`);
  assert.deepEqual(proposal.prompt.suggestions,["Examine the rope"]);
  const turn={...t,memory,round,text:proposal.text,update:proposal.prompt.story,question:proposal.prompt.question};
  assert.ok(assessTurn(turn).accepted);
  const forged=structuredClone(turn);
  forged.text=proposal.text.replace("lift its loose hatch","leave its loose hatch shut");
  for (const o of forged.update.outcomes!) o.quote=forged.text;
  assert.equal(assessTurn(forged).accepted,false);
  const after=commitTurn(turn,true);
  assert.deepEqual(after.actions?.map(a=>a.status),["resolved","resolved"]);
  assert.equal(after.custody?.length ?? 0,0);
  area.observations=[boat,{...hatch,requires:"The skipper agrees."}];
  assert.equal(attempt(),undefined);
  area.observations=[boat,{...hatch,commands:["Lift the fishing boat’s loose hatch and inspect the rope"]}];
  assert.equal(attempt(),undefined);
  area.observations=[boat,hatch,{...hatch}];
  assert.equal(attempt(),undefined);
  area.observations=[boat,hatch];
  memory.world=[{subject:"hatch",quote:"The hatch is sealed.",witnesses:view.witnesses,history:[]}];
  assert.equal(attempt(),undefined);
});

test("joint inspection needs an exact, available and unopposed reversible test",()=>{
  const t=snapshot("opening").before;
  const {plan,view,party}=t;
  const area=plan.areas.find(a=>a.id===view.areaId)!;
  const text="Raise the tent flap and examine the tracks";
  const test={kind:"test" as const,commands:[text],subjects:["tent flap","tracks"],
    finding:"Two sets of tracks run uphill into the pines.",question:"Which trail do you follow?",
    suggestions:["Follow the tracks","Check the camp"]};
  area.observations=[test];
  const names=party.map(p=>p.name);
  const actions=party.map((h,i)=>({actionId:`s${i}`,text,playerId:h.playerId!}));
  const round:SkillCheckRound={actions,party:true,results:[]};
  const memory=emptyMemory();
  const attempt=()=>informationRound(plan,area.id,memory,round,names,view.witnesses);
  const batch=attempt()!;
  assert.ok(batch);
  const turn={...t,memory,round,text:batch.text,update:batch.prompt.story,question:batch.prompt.question};
  assert.ok(assessTurn(turn).accepted);
  assert.equal(assessTurn({...turn,text:"The tracks are visible."}).accepted,false);
  for (const a of actions) a.text="Raise the tent flap";
  assert.equal(attempt(),undefined);
  area.observations.push({...test,commands:["Raise the tent flap"],finding:"A muddy path comes into view."});
  assert.match(attempt()!.text,/raise the tent flap\. A muddy path/);
  area.observations=[test];
  for (const a of actions) a.text=text;
  actions[1].text+=" and take the tent";
  assert.equal(attempt(),undefined);
  actions[1].text=text;
  for(const action of actions) action.text="Raise the tent flap beneath the pine and examine the tracks";
  const pine={...test,commands:["Tap the old pine"],subjects:["old pine","pine"]};
  area.observations=[pine,{...test,commands:["Raise the tent flap beneath the old pine and examine the tracks"]}];
  assert.ok(attempt());
  area.observations.push({...pine,subjects:["young pine","pine"]});
  assert.equal(attempt(),undefined);
  for(const action of actions) action.text=text;
  area.observations=[{...test,requires:"The ranger gives permission."}];
  assert.equal(attempt(),undefined);
  area.observations=[test,{...test}];
  assert.equal(attempt(),undefined);
  area.observations=[test];
  memory.world=[{subject:"tent flap",quote:"The tent flap is locked.",witnesses:view.witnesses,history:[]}];
  assert.equal(attempt(),undefined);
});

test("mixed information turns use only pre-turn knowledge and preserve each discovery on reload",()=>{
  const t=snapshot("opening").before;
  const {plan,view,party}=t;
  const area=plan.areas.find(a=>a.id===view.areaId)!;
  area.description="A painted lamp hangs beside a landing sign.";
  const [lamp,sign,reply]=area.observations!;
  const names=party.map(p=>p.name);
  const attempt=(texts:string[],witnesses:string[]=[])=>{
    const memory=emptyMemory();
    const round:SkillCheckRound={party:true,results:[],actions:texts.map((text,i)=>({
      text,actionId:`seat-${i}`,playerId:view.witnesses[i]}))};
    if (witnesses.length) memory.ledger=[{areaId:area.id,subject:area.name,kind:"discovery",quote:lamp.finding,witnesses}];
    trackActions(memory,area.name,round,undefined,undefined,false,false,view.witnesses,names);
    const before=structuredClone(memory);
    const batch=informationRound(plan,area.id,memory,round,names,view.witnesses);
    assert.deepEqual(memory,before);
    if (!batch) return;
    const turn={...t,round,memory,text:batch.text,update:batch.prompt.story,question:batch.prompt.question};
    const verdict=assessTurn(turn);
    assert.ok(verdict.accepted,JSON.stringify(verdict));
    return CampaignPlaySchema.shape.narrative.parse(JSON.parse(JSON.stringify(commitTurn(turn,true))))!;
  };
  const ask="Ask Mara who changes the panes";
  const inspect="Inspect the painted lamp";
  const read="Read the landing sign";
  for (const texts of [[inspect,ask],[ask,inspect],[ask,read]]) {
    assert.equal(attempt(texts),undefined);
    if(texts.includes(read)) assert.equal(attempt(texts,[view.witnesses[0]])?.callbacks[0].quote,reply.finding);
    else assert.equal(attempt(texts,[view.witnesses[0]]),undefined);
  }
  for (const texts of [[ask,read],[read,ask]]) {
    const result=attempt(texts,view.witnesses)!;
    assert.equal(result.callbacks[0].quote,reply.finding);
    assert.deepEqual(new Set(result.ledger?.filter(e=>e.kind==="discovery").map(e=>e.quote)),
      new Set([lamp.finding,sign.finding,reply.finding]));
    assert.equal(result.actions?.filter(openAction).length,0);
  }
  const survey=attempt(["Inspect the surroundings",read])!;
  assert.deepEqual(survey.ledger?.filter(e=>e.kind==="discovery").map(e=>e.quote),[sign.finding]);
  assert.equal(attempt(["Take the lamp",read]),undefined);
  assert.equal(attempt([inspect,"Read the landing sign and move it"]),undefined);
});

test("a local appeal and a qualified inspection bind independently to their authored opening evidence",()=>{
  const t=snapshot("opening").before;
  const {plan,party,view,round}=t;
  const area=plan.areas.find(a=>a.id===view.areaId)!;
  const [lamp,,reply]=area.observations!;
  lamp.subjects=["grooves","lamp"];
  Object.assign(reply,{publicIntroduction:true,requires:undefined,commands:["Ask Mara what needs attention"],
    finding:'Mara nods. “The river is rising. We need to warn the people at the landing.”'});
  const memory=emptyMemory();
  rememberOpening(plan,memory,"You arrive in Greenbank.",view.witnesses,"The village of Greenbank sits beside a river.");
  t.memory=CampaignPlaySchema.shape.narrative.parse(memory)!;
  round.actions[0].text="Examine the grooves on the lamp beside Mara.";
  round.actions[1].text="Ask Mara what urgent trouble Greenbank needs help with.";
  const compile=()=>informationRound(plan,area.id,t.memory,round,party.map(h=>h.name),view.witnesses);
  const batch=compile()!;
  assert.match(batch.text,/grooves on the lamp beside Mara/);
  Object.assign(t,{text:batch.text,question:batch.prompt.question,update:batch.prompt.story});
  assert.equal(assessTurn(t).accepted,true);
  const saved=commitTurn(structuredClone(t),true);
  for (const source of [lamp,reply]) assert.ok(saved.ledger?.some(e=>e.quote===source.finding));
  assert.equal(saved.actions?.filter(openAction).length,0);
  const inspect=round.actions[0].text;
  for (const bad of [inspect.replace("lamp","wheel"),inspect.replace("Mara","stranger"),inspect.replace("."," and take it.")]) {
    round.actions[0].text=bad;
    assert.equal(compile(),undefined);
  }
  round.actions[0].text=inspect;
  t.memory.openingCommunity!.witnesses=view.witnesses.slice(0,1);
  assert.equal(compile(),undefined);
  t.memory.openingCommunity!.witnesses=view.witnesses;
  round.actions[1].text=round.actions[1].text.replace("Greenbank","Southbank");
  assert.equal(compile(),undefined);
});

test("an exact investigation receipt proves a finding without a wording heuristic, never for another seat or roll",()=>{
  for (const success of [false,true]) for (const checked of [0,1]) {
    const t=snapshot("opening").before;
    const {plan,party,round,view}=t;
    const task=plan.mainStory.milestones[0].skillChallenges![0];
    Object.assign(task,{areaId:view.areaId,commands:["Examine the frame"],
      success:"The frame bears fresh scratches around the latch.",setback:"The fog obscures the scratches."});
    t.memory=emptyMemory();
    round.actions[checked].text="Examine the frame";
    round.actions[checked].plannedCheck=task.check;
    round.actions[1-checked].text="Read the landing sign";
    const actor=round.actions[checked].playerId;
    round.results=[{playerId:actor,skill:"investigation",success,challengeId:"check:0:0",summary:success?"Passed":"Failed"}];
    trackActions(t.memory,view.location,round,undefined,undefined,false,false,view.witnesses);
    const compile=()=>informationRound(plan,view.areaId!,t.memory,round,party.map(h=>h.name),view.witnesses);
    const batch=compile()!;
    t.text=batch.text;
    t.update=batch.prompt.story;
    t.question=batch.prompt.question;
    const entry=t.update.outcomes![checked];
    assert.equal(entry.status,success?"success":"failure");
    assert.equal(t.update.outcomes![1-checked].status,"resolved");
    const proof=inspectionProof(plan,view,t.memory,round,party)!;
    const text=round.actions[checked].text;
    assert.ok(proof(entry,text,actor));
    assert.ok(!proof(entry,text,round.actions[1-checked].playerId));
    assert.ok(!proof({...entry,quote:entry.quote+" The gate opens."},text,actor));
    if (success) assert.equal(inspectionResult(text,entry.quote),false);
    assert.equal(assessTurn(t).accepted,true);
    const saved=commitTurn(structuredClone(t),true);
    assert.equal(saved.actions?.find(a=>a.playerId===actor)?.check,round.results[0].summary);
    assert.equal(saved.benefits?.length ?? 0,Number(success));
    assert.equal(saved.actions?.find(a=>a.playerId!==actor)?.check,undefined);
    const roll=round.results[0];
    for (const invalid of [[],[roll,roll],[{...roll,skill:"stealth" as const}],
      [{...roll,playerId:round.actions[1-checked].playerId}],[{...roll,challengeId:null}]]) {
      round.results=invalid;
      assert.equal(compile(),undefined);
    }
    round.results=[roll];
    t.memory.actions![0].witnesses=[actor];
    assert.equal(compile(),undefined);
  }
});

test("same-named areas keep separate witnessed memories through a reload, including legacy saves",()=>{
  const west={location:"Landing",areaId:"west",witnesses:["a"]};
  const east={...west,areaId:"east"};
  const note="The door is barred.";
  const first=rememberScene(emptyMemory(),west,note,{fact:note,callback:{quote:note}});
  const second=rememberScene(first,east,"The stairs are clear.",{fact:"The stairs are clear."});
  const saved=CampaignPlaySchema.shape.narrative.parse(JSON.parse(JSON.stringify(second)))!;
  assert.deepEqual(recallScene(saved,west).scene?.facts,[note]);
  assert.deepEqual(recallScene(saved,east).scene?.facts,["The stairs are clear."]);
  assert.equal(saved.callbacks[0].areaId,"west");
  const plan=structuredClone(fixed.plan);
  plan.areas[0].name=plan.areas[1].name="Landing";
  const ambiguous=viewpoint(plan,null,[],{location:"Landing",playerIds:["a"]});
  assert.equal(ambiguous.areaId,null);
  assert.equal(recallScene(saved,ambiguous).scene,undefined);
  assert.equal(recallScene(saved,{...west,witnesses:["a","b"]}).scene,undefined);
  const legacy={...first,scenes:first.scenes.map(({areaId,...scene})=>scene)};
  assert.deepEqual(recallScene(legacy,west).scene?.facts,[note]);
});

test("a restated finale operation cannot change the world before the battle",()=>{
  const t=snapshot("aftermath").before;
  t.victory=false;
  t.round.actions[0].text="Proceed with opening the relief channel despite the guardians.";
  const quote=`${t.party[0].name} operates the controls, opening the relief channel.`;
  t.text=quote;
  t.update={outcomes:[{action:0,status:"resolved",quote}],world:[{subject:"relief channel",quote}]};
  const verdict=assessTurn(t);
  assert.match(verdict.error!,/final choice/);
  assert.equal(commitTurn(t,verdict.accepted).world?.some(w=>w.quote===quote) ?? false,false);
});

test("counterfactuals cannot invert checks, force conflicting actions or claim the finale before combat",()=>{
  for (const title of ["failed check","conflicting plans","aftermath"]) {
    const {before:t}=snapshot(title);
    if (title==="aftermath") t.victory=false;
    else for (const o of t.update.outcomes!) o.status=title==="failed check" ? "success" : "resolved";
    const verdict=assessTurn(t);
    assert.equal(verdict.accepted,false,title);
    const next=commitTurn(t,verdict.accepted);
    assert.ok(!next.finale);
    for (const a of t.round.actions) assert.ok(next.actions?.some(r=>r.actionId===a.actionId && openAction(r)),title);
  }
});

test("save boundaries preserve discovery attribution, irreversible costs, and individual withdrawal rights",()=>{
  const restore=(title:string)=>{
    const t=snapshot(title).before;
    return CampaignPlaySchema.shape.narrative.parse(JSON.parse(JSON.stringify(commitTurn(t,assessTurn(t).accepted))))!;
  };
  assert.deepEqual(restore("split").ledger?.find(r=>r.kind==="discovery")?.witnesses,["player-2"]);
  assert.equal(restore("restore and retry").mechanisms?.[0].outcome,undefined);
  const paid=restore("alternate approach").mechanisms![0];
  assert.equal(paid.outcome,"bypassed");
  assert.equal(paid.cost,fixed.plan.preparation!.puzzles[0].mechanics!.bypassCost);
  assert.equal(restore("aftermath").mechanisms![0].cost,paid.cost);
  const memory=restore("conflicting plans");
  const {plan,progress,round}=snapshot("conflicting plans").before;
  const [a,b]=round.actions;
  const cancel=`Withdraw my action: ${a.text}`;
  withdrawIntent(memory,b.playerId,cancel);
  assert.equal(memory.actions!.filter(openAction).length,2);
  withdrawIntent(memory,a.playerId,cancel);
  assert.deepEqual(memory.actions!.filter(openAction).map(r=>r.playerId),[b.playerId]);
  const play={plan,progress,narrative:memory,session:{status:"active" as const,number:1,decision:null}};
  assert.match(endingError(play,progress,[],"failed",undefined,undefined,false,{confirmed:"failed"})!,/outstanding/);
});

type Historical={
  id:string; submissions:{id:string;seat:string;text:string;planned:boolean}[];
  checks:{seat:string;skill:NonNullable<SkillCheckRound["results"][number]["skill"]>;success:boolean}[];
  outcomes:NonNullable<StoryUpdate["outcomes"]>|null; draft?:string; privateTo?:string[];
};
const turns:Historical[]=["story-turns.jsonl","story-fresh.jsonl"].flatMap(file=>
  fixture(file).trim().split("\n").map(line=>JSON.parse(line)));

test("fresh batch action counts are reproducible even without valid run summaries",()=>{
  const beats=turns.slice(405).map(({id,submissions,outcomes})=>JSON.stringify({
    beat:id,live:true,durationMs:1,requests:1,validatedMs:outcomes ? 1 : null,submissions,outcomes,
  }));
  const {metrics,simulationPassed}=storyReport([beats.join("\n")]);
  assert.equal(metrics.submissions,326);
  assert.equal(metrics.fulfilled,266);
  assert.equal(metrics.rejected,15);
  assert.equal(metrics.fulfillment,266/326);
  assert.equal(metrics.solo,234);
  assert.equal(metrics.invalidSolo,5);
  assert.equal(metrics.simultaneous,46);
  assert.equal(metrics.invalidSimultaneous,5);
  assert.equal(simulationPassed,false);
});

test("the stalled two-surface comparison needs two actual rolls and one unambiguous local challenge",()=>{
  const original=turns.find(t=>t.id==="80c4c28:0f986314:19")!;
  const t=snapshot("opening").before;
  const {plan,party,view}=t;
  const task=plan.mainStory.milestones[0].skillChallenges![0];
  Object.assign(task,{areaId:view.areaId,commands:["Compare the chalk marks","Study the wheel marks","Examine the doorstep chalk"],
    trigger:"The wheel and doorstep show matching chalk marks; the heroes compare them.",
    success:"The marks align like a repeated stamp, and Brynja offers a clean rubbing to carry.",
    setback:"A scuff blurs the doorstep mark; Brynja’s account and Rafi’s directions remain available."});
  const actions=original.submissions.map(s=>({text:s.text,playerId:s.seat,actionId:s.id,plannedCheck:task.check}));
  const names=actions.map(a=>party.find(h=>h.playerId===a.playerId)!.name);
  const id=challengeId(plan,view.areaId!,actions[0].text,task.check);
  assert.equal(id,"check:0:0");
  for (const edit of ["wheel and lintel","wheel and doorstep and leave","wheel or doorstep","wheel and doorstep if safe"])
    assert.equal(challengeId(plan,view.areaId!,actions[0].text.replace("wheel and doorstep",edit),task.check),null);
  assert.equal(challengeId(plan,"elsewhere",actions[0].text,task.check),null);
  const first={playerId:original.checks[0].seat,skill:task.check.skill,success:original.checks[0].success,summary:"First",challengeId:id};
  assert.equal(recordedOutcomes(plan,view.areaId!,{actions,results:[first]},names),undefined);
  assert.equal(recordedOutcomes(plan,view.areaId!,{actions,results:[first,first]},names),undefined);
  const second={...first,playerId:actions[1].playerId,summary:"Second"};
  for (const success of [true,false]) {
    const round={party:true,actions,results:[{...second,success},{...first,success}]};
    const compiled=recordedOutcomes(plan,view.areaId!,round,names)!;
    const update={outcomes:compiled.outcomes};
    const text=compiled.outcomes[0].quote;
    assert.equal(compiled.outcomes[1].quote,text);
    assert.equal(text.split(success ? task.success : task.setback).length,2);
    assert.ok(assessTurn({...t,round,update,text,memory:emptyMemory()}).accepted);
  }
  assert.equal(recordedOutcomes(plan,view.areaId!,{actions,results:[first,{...second,success:false}]},names),undefined);
  const site=plan.areas.find(a=>a.id===view.areaId)!;
  site.description="The cart’s wheels are gritty.";
  const qualified=actions.map(a=>({...a,text:a.text.replace("wheel","cart wheel")}));
  const bind=()=>challengeId(plan,view.areaId!,qualified[0].text,task.check);
  assert.equal(bind(),id);
  assert.equal(challengeId(plan,view.areaId!,qualified[0].text.replace("cart","wagon"),task.check),null);
  const mixed={party:true,actions:qualified,results:[second,{...first,success:false}]};
  const outcomes=recordedOutcomes(plan,view.areaId!,mixed,names)!.outcomes;
  assert.deepEqual(outcomes.map(o=>o.status),["failure","success"]);
  assert.ok(outcomes[0].quote.endsWith(task.setback) && outcomes[1].quote.endsWith(task.success));
  assert.ok(assessTurn({...t,round:mixed,update:{outcomes},text:outcomes.map(o=>o.quote).join("\n\n"),memory:emptyMemory()}).accepted);
  task.setback="The rain erases both marks.";
  assert.equal(recordedOutcomes(plan,view.areaId!,mixed,names),undefined);
  site.description+=" The wagon’s wheel is shiny.";
  assert.equal(bind(),null);
  plan.mainStory.milestones[0].skillChallenges!.push(structuredClone(task));
  assert.equal(challengeId(plan,view.areaId!,actions[0].text,task.check),null);
});

function historicalRound(t:Historical):SkillCheckRound {
  return {party:true,actions:t.submissions.map(s=>({
    actionId:s.id,playerId:s.seat,text:s.text,
    // Old traces store only the presence of a plan. These placeholders are
    // never used to authorize or roll a check.
    plannedCheck:s.planned ? {skill:(t.checks.find(c=>c.seat===s.seat) ?? t.checks[0]).skill,
      dc:10,reason:"Historical presence flag"} : null,
  })),results:t.checks.map(c=>({playerId:c.seat,skill:c.skill,success:c.success,summary:c.success?"Passed":"Failed"}))};
}

test("a witnessed group refusal settles the delivered request but grants no permission",()=>{
  const request=turns.find(t=>t.id==="80c4c28:6e6fde2a:57")!;
  const reply=turns.find(t=>t.id==="80c4c28:6e6fde2a:60")!;
  const view={areaId:"tent",location:"Tent",witnesses:["player-1","player-3"]};
  const round=historicalRound(request);
  const memory=rememberScene(emptyMemory(),view,request.outcomes![0].quote,{outcomes:request.outcomes!},[],null,round.actions);
  trackActions(memory,view.location,round,request.outcomes!,undefined,false,false,view.witnesses,["Cora"]);
  const quote=reply.outcomes![0].quote;
  const group="Cora sees Ciro’s hired muscle advance toward the release fixture. One calls out, “Neither control. We’ll stop you if we have to.”";
  function answer(line=quote,extra=group,seat="player-3",scene=view,prior=memory) {
    const wait=historicalRound(reply);
    wait.actions[0].playerId=seat;
    const outcomes=[{...reply.outcomes![0],quote:line}];
    const next=rememberScene(structuredClone(prior),scene,`${line}\n\n${extra}`,{outcomes},[],null,wait.actions);
    trackActions(next,scene.location,wait,outcomes,undefined,false,false,scene.witnesses,["Cora"]);
    return CampaignPlaySchema.shape.narrative.parse(JSON.parse(JSON.stringify(next)))!;
  }
  const saved=answer();
  assert.equal(saved.actions!.filter(openAction).length,0);
  assert.equal(saved.actions!.find(a=>a.actionId==="11-0")!.fulfilledBy,"12-0");
  assert.equal(saved.scenes[0].deferred,undefined);
  assert.deepEqual(saved.mechanisms,memory.mechanisms);
  assert.deepEqual(saved.custody,memory.custody);
  const ambiguous=structuredClone(memory);
  ambiguous.actions!.push({...ambiguous.actions![0],actionId:"other"});
  for (const other of [answer(quote,""),answer(quote.replace("Ciro","Nia")),answer(quote,group,"player-1"),
    answer(quote.replace("He raises","Nia raises")),answer(quote,group,"player-3",{...view,areaId:"elsewhere"}),
    answer(quote,group,"player-3",{...view,witnesses:["player-3"]}),answer(quote,group,"player-3",view,ambiguous)])
    assert.ok(other.actions!.some(a=>a.actionId==="11-0" && openAction(a)));
});

test("a closer joint inspection needs a concrete comparison and a supported conclusion",()=>{
  const t=turns.find(t=>t.id==="80c4c28:c9991f55:19")!;
  const intent=t.submissions[0].text;
  assert.ok(inspectionResult(intent,t.draft!));
  assert.ok(!inspectionResult(intent,t.draft!.split(". ")[0]));
  assert.ok(!inspectionResult(intent,t.draft!.replace("moon overhead","sky overhead")));
  assert.ok(!inspectionResult(intent,t.draft!.replace("confirming","perhaps confirming")));
});

test("664 accepted historical turns preserve disposition and findings; reversing a recorded roll must fail",()=>{
  assert.equal(new Set(turns.map(t=>t.id)).size,685);
  const accepted=turns.filter(t=>t.outcomes);
  assert.equal(accepted.length,664);
  for (const t of accepted) {
    const round=historicalRound(t);
    const outcomes=t.outcomes!;
    assert.equal(checkDisposition(round,outcomes),null,t.id);
    for (const o of outcomes) if (o.status==="resolved" || o.status==="success")
      assert.ok(inspectionResult(round.actions[o.action].text,o.quote),t.id);
    for (const roll of round.results) {
      const changed=round.results.map(r=>r===roll ? {...r,success:!r.success} : r);
      assert.ok(checkDisposition({...round,results:changed},outcomes),t.id);
    }
  }
});

test("21 rejected drafts never grant credit; recorded checks remain with their owners",()=>{
  for (const t of turns.filter(t=>!t.outcomes)) {
    const round=historicalRound(t);
    const memory=emptyMemory();
    trackActions(memory,"Fixture",round,undefined,undefined,false,false,t.privateTo ?? round.actions.map(a=>a.playerId));
    const saved=CampaignPlaySchema.shape.narrative.parse(JSON.parse(JSON.stringify(memory)))!;
    assert.equal(saved.actions!.filter(openAction).length,round.actions.length,t.id);
    for (const a of round.actions) {
      const entry=saved.actions!.find(r=>r.actionId===a.actionId)!;
      assert.equal(entry.playerId,a.playerId);
      assert.equal(entry.check,round.results.find(r=>r.playerId===a.playerId)?.summary);
      assert.equal(entry.evidence,undefined);
      if (a.plannedCheck && !entry.check)
        assert.match(checkDisposition(round,[{action:round.actions.indexOf(a),quote:t.draft!,status:"resolved"}])!,/planned skill check/);
    }
  }
  const comparison=turns.find(t=>t.id==="fdd586b:d995d57c:31")!;
  assert.equal(checkDisposition(historicalRound(comparison),[{action:0,status:"failure",
    quote:comparison.draft!.replaceAll("**","").split(" A worker")[0]}]),null);
});
