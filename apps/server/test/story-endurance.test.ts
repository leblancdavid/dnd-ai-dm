import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { CampaignPlanSchema, CampaignPlaySchema, RULESET, type CampaignPlay, type Character } from "@dnd/shared";
import { mockScenario } from "../src/mock-scenario";
import { advanceDevelopments, emptyMemory, endingError, settledPuzzles, trackActions } from "../src/story-state";
import { checkStoryUpdate, rememberOpening, rememberScene, type StoryUpdate } from "../src/story-memory";
import { achieved, branchEffects } from "../src/story-director";
import { preparedMove } from "../src/story-puzzles";
import { publicPayoff, revisitedChecks, sceneBlueprint, turnBrief } from "../src/turn-brief";

test("a private physical setback cautions a later attempt without sharing its history",()=>{
  const brief={length:"one-off",oneOffHours:1,partyRange:{min:2,max:2}} as const;
  const plan=CampaignPlanSchema.parse({...mockScenario(brief).blueprint,ruleset:RULESET,...brief});
  const area=plan.areas[0];
  const task=plan.mainStory.milestones[0].skillChallenges![0];
  Object.assign(task,{areaId:area.id,commands:["Secure the cart","Catch the wheel"]});
  const party=[{name:"Ada",playerId:"a"},{name:"Ben",playerId:"b"}] as Character[];
  const memory=emptyMemory();
  memory.actions=[{actionId:"old",playerId:"a",location:area.name,witnesses:["a"],status:"failure",
    check:"private roll",intent:"Secure the sliding cart, then privately ask about the debt.",
    evidence:"The cart rolls past Ada. A creditor retrieves it."}];
  const packet=(text:string)=>{
    const brief=turnBrief(plan,{currentAreaId:area.id,quests:[],revision:0,areas:[],paths:[],elapsedMinutes:0,
      exploration:[]},undefined,memory,party,false,[{actionId:"new",playerId:"b",text}],true);
    assert.doesNotMatch(brief,/creditor|private roll|sliding cart|the debt/);
    return JSON.parse(brief.split("\n").at(-1)!);
  };
  assert.deepEqual(packet("Secure the loose cart away from the edge.").changedOpportunity.actions,[0]);
  memory.actions[0].status="success";
  memory.actions[0].intent="Secure the sliding cart and ask about the debt.";
  memory.actions[0].evidence="Ada secures the cart. A creditor speaks.";
  assert.deepEqual(packet("Catch the loose cart before it slips.").changedOpportunity.actions,[0]);
  const attempts=[{playerId:"b",text:"Catch the loose cart before it slips."},{playerId:"a",text:"Ask for help"}];
  assert.deepEqual(revisitedChecks(plan,area,memory,attempts,true),[]);
  memory.scenes=[{location:area.name,witnesses:["a"],facts:[],recent:[memory.actions[0].evidence!]}];
  assert.deepEqual(revisitedChecks(plan,area,memory,attempts,true),[0]);
  assert.equal(packet("Catch another loose cart").changedOpportunity,undefined);
  assert.equal(packet("Push the loose cart").changedOpportunity,undefined);
  assert.equal(packet("Secure the gate").changedOpportunity,undefined);
  memory.actions[0].location="Elsewhere";
  assert.equal(packet("Secure the cart").changedOpportunity,undefined);
});

test("a shared reading supplies a conditional speaker lead only for its own topic",()=>{
  const brief={length:"one-off",oneOffHours:1,partyRange:{min:2,max:2}} as const;
  const plan=CampaignPlanSchema.parse({...mockScenario(brief).blueprint,ruleset:RULESET,...brief});
  const area=plan.areas[0];
  plan.npcs[0]={...plan.npcs[0],name:"Rosa",areaId:area.id,role:"Harbor pilot"};
  const account='Rosa says, "The old ferry still calls there."';
  area.observations=[{kind:"ask",commands:["Ask Rosa about East Bay"],subjects:["East Bay"],
    requires:"The brass plate says East Bay.",finding:account,question:"Where do you go next?",suggestions:["Look around"]}];
  const progress={currentAreaId:area.id,quests:[],revision:0,areas:[],paths:[],elapsedMinutes:0,exploration:[]};
  const party=[{name:"Ada",playerId:"a"},{name:"Ben",playerId:"b"}] as Character[];
  const memory=emptyMemory();
  memory.actions=[{actionId:"read",playerId:"a",location:area.name,status:"resolved",witnesses:["a","b"],
    intent:"Read the brass plate.",evidence:"Ada reads the brass plate. The plate says East Bay."}];
  const packet=(text="Ask Rosa if she knows where East Bay is.")=>JSON.parse(turnBrief(plan,progress,undefined,memory,
    party,false,party.map((h,i)=>({playerId:h.playerId!,actionId:`ask${i}`,text})),true).split("\n").at(-1)!);
  assert.deepEqual(packet().readingFollowUps.followUps[0].actions,[0,1]);
  assert.equal(packet().readingFollowUps.followUps[0].account,account);
  assert.equal(packet().publicAnswers,undefined);
  assert.equal(packet("Ask Rosa about West Bay.").readingFollowUps,undefined);
  memory.actions[0].witnesses=["a"];
  assert.equal(packet().readingFollowUps.followUps[0].account,account);
  memory.actions[0].witnesses=[];
  assert.equal(packet().readingFollowUps,undefined);
  memory.actions[0].witnesses=["a","b"];
  memory.actions[0].status="deferred";
  assert.equal(packet().readingFollowUps,undefined);
});

test("compact inspections retrieve only relevant local hooks and keep timing conditions intact",()=>{
  const brief={length:"one-off",oneOffHours:1,partyRange:{min:2,max:2}} as const;
  const plan=CampaignPlanSchema.parse({...mockScenario(brief).blueprint,ruleset:RULESET,...brief});
  const area=plan.areas[0];
  const hook="A folded flag on the shelf has a torn edge.";
  const note=`At the ${area.name}, examining the whistle after it sounds reveals salt.`;
  plan.sideStories=[{...plan.sideStories[0],areaId:area.id,hook},
    {...plan.sideStories[0],areaId:plan.areas[1].id,hook:"A folded flag hides a secret."}];
  plan.detourGuidance=`${note} At the pier, the whistle is missing.`;
  const progress={currentAreaId:area.id,quests:[],revision:0,areas:[],paths:[],elapsedMinutes:0,exploration:[]};
  const read=(text:string)=>JSON.parse(turnBrief(plan,progress,undefined,emptyMemory(),
    [{name:"Ada",playerId:"a"}] as Character[],false,[{playerId:"a",actionId:"inspect",text}],true)
    .split("\n").at(-1)!).inspectionContext?.notes;
  assert.deepEqual(read("Look closely at the folded flag beside the map."),[hook]);
  assert.deepEqual(read("Examine the whistle above the shelf."),[note]);
  assert.deepEqual(read("Examine the shelf beside the whistle."),[hook]);
  assert.equal(read("Examine the whistle if the door opens."),undefined);
});

test("a distant investigation recalls the public opening without turning hearsay into a fact",()=>{
  const brief={length:"one-off",oneOffHours:1,partyRange:{min:2,max:2}} as const;
  const plan=CampaignPlanSchema.parse({...mockScenario(brief).blueprint,ruleset:RULESET,...brief});
  const party=[{name:"Ada",playerId:"a"},{name:"Ben",playerId:"b"}] as Character[];
  const before=emptyMemory();
  const sound="Across the harbor a mooring rope snaps.";
  const account="The porter whispers, “I think the ferryman cut it.”";
  rememberOpening(plan,before,`${sound}\n\n**The story begins**\n\n${account}`,["a","b"],"Unrelated background.");
  const memory=CampaignPlaySchema.shape.narrative.parse(JSON.parse(JSON.stringify(before)))!;
  const progress={currentAreaId:"bell",quests:[],revision:0,areas:[],paths:[],elapsedMinutes:0,exploration:[]};
  const read=()=>JSON.parse(turnBrief(plan,progress,undefined,memory,party,false,
    [{playerId:"a",actionId:"inspect",text:"Examine the broken rope."}],true).split("\n").at(-1)!).opening;
  assert.equal(read().heard,`${sound}\n${account}`);
  assert.equal(memory.world,undefined);
  assert.equal(memory.ledger,undefined);
  memory.openingAccount!.witnesses=["a"];
  assert.equal(read(),undefined);
  delete memory.openingAccount;
  assert.equal(read(),undefined);
});

test("a paid bypass suppresses the ordinary closing image and preserves only witnessed costs",()=>{
  const brief={length:"one-off",oneOffHours:1,partyRange:{min:2,max:2}} as const;
  const plan=CampaignPlanSchema.parse({...mockScenario(brief).blueprint,ruleset:RULESET,...brief});
  const party=[{name:"Ada",playerId:"a"},{name:"Ben",playerId:"b"}] as Character[];
  const memory=emptyMemory();
  const objective=plan.mainStory.climax!.routes![0].objective!;
  objective.aftermath="The unbroken windows shine at sunset.";
  memory.finale={route:0,condition:objective.condition};
  const progress={currentAreaId:"bell",quests:[],revision:0,areas:[],paths:[],elapsedMinutes:0,exploration:[]};
  const packet=()=>turnBrief(plan,progress,undefined,memory,party,true);
  const blueprint=()=>sceneBlueprint(plan,progress,undefined,"",plan.encounters,memory);
  const cost="The windows shatter.";
  memory.mechanisms=[{index:0,progress:"The door opens.",outcome:"solved",witnesses:["a","b"]}];
  assert.match(packet(),/unbroken windows/);
  assert.match(JSON.stringify(blueprint()),/unbroken windows/);
  Object.assign(memory.mechanisms[0],{outcome:"bypassed",cost});
  assert.doesNotMatch(packet(),/unbroken windows/);
  assert.match(packet(),/windows shatter/);
  assert.doesNotMatch(JSON.stringify(blueprint()),/unbroken windows/);
  assert.equal(blueprint().mainStory.climax?.routes?.[0].objective?.result,objective.result);
  memory.mechanisms[0].witnesses=["a"];
  assert.doesNotMatch(packet(),/windows shatter|unbroken windows/);
  assert.equal(objective.aftermath,"The unbroken windows shine at sunset.");
});

test("live victory narration sees the earned consequence and shared receipts without a private solution",()=>{
  const brief={length:"one-off",oneOffHours:1,partyRange:{min:2,max:2}} as const;
  const plan=CampaignPlanSchema.parse({...mockScenario(brief).blueprint,ruleset:RULESET,...brief});
  const party=[{name:"Ada",playerId:"a"},{name:"Ben",playerId:"b"}] as Character[];
  const route=plan.mainStory.climax!.routes![0], objective=route.objective!;
  const areaId=plan.encounters[plan.mainStory.climax!.encounterIndex].areaId;
  const memory=emptyMemory(),witnesses=["a","b"];
  const proof={actionId:"won",playerId:"a",actor:"Ada",revision:3,areaId,witnesses,
    intent:objective.commands[0],quote:`Ada acts. ${objective.result}`};
  memory.finale={route:0,condition:objective.condition,proof};
  memory.actions=[{...proof,location:"Tower",status:"resolved",evidence:proof.quote}];
  const name=plan.npcs[0].name;
  const first=name.split(" ")[0];
  plan.mainStory.climax!.requiredBattle!.identities=[`${name}, private title`];
  memory.actions.push({...proof,actionId:"guard",status:"denied",intent:"Ask for passage",
    location:plan.areas.find(a=>a.id===areaId)!.name,evidence:`${first} blocks the gate.`,witnesses:["a"]});
  memory.ledger=[{kind:"discovery",subject:"cause",quote:"The mason was paid to lie.",witnesses:["a"]},
    {kind:"combat",subject:"battle",quote:"The sentries fall back.",witnesses},
    {kind:"choice",subject:"boat",quote:"Ben chose to tow the ferry.",witnesses}];
  memory.custody=[{item:"spare lamp",mode:"possession",holder:"ada",quote:"Ada takes the lamp.",witnesses},
    {item:"sealed note",mode:"possession",holder:"ben",quote:"Ben takes the note.",witnesses:["b"]}];
  memory.mechanisms=[{index:0,progress:"The door opens.",outcome:"bypassed",cost:"The windows shatter.",witnesses}];
  memory.mechanisms.push({index:1,progress:"The hidden sluice opens.",outcome:"solved",witnesses:["b"]});
  objective.aftermath="The unbroken windows shine at sunset.";
  plan.mainStory.climax!.routes![1].consequence="The crowd celebrates the other choice.";
  const packet=()=>publicPayoff(plan,areaId!,memory,party);
  const image=`${first} thanks the crew for the crossing. Later, ${first} sets out a cup for each sailor.`;
  objective.aftermath=image;
  assert.equal(JSON.parse(packet()!).publicAftermath,undefined);
  const savedStations=memory.mechanisms;
  memory.mechanisms=[];
  memory.relationships=[{npc:1,facet:"promise",quote:"The mason promises to mend the roof.",witnesses}];
  assert.equal(JSON.parse(packet()!).publicAftermath,undefined);
  const battle=plan.mainStory.climax!.requiredBattle!;
  const identities=battle.identities;
  battle.identities=["Clockwork sentinels"];
  assert.equal(JSON.parse(packet()!).publicAftermath.image,image);
  memory.relationships[0].npc=0;
  assert.equal(JSON.parse(packet()!).publicAftermath,undefined);
  memory.relationships=[];
  proof.witnesses=["a"];
  assert.equal(packet(),undefined);
  proof.witnesses=witnesses;
  battle.identities=identities;
  memory.mechanisms=savedStations;
  objective.aftermath="The unbroken windows shine at sunset.";
  const reply="The ferry keeper says, “Thank you for saying goodbye.”";
  const acceptance="Ben shares the invitation. A sailor replies, “We accept.”";
  memory.scenes=[{location:"Dock",witnesses,facts:[],recent:[reply]},
    {location:"Cabin",witnesses:["b"],facts:[],recent:["The captain says, “Secret orders.”"]}];
  memory.actions.push({...memory.actions[0],actionId:"invite",evidence:acceptance},
    {...memory.actions[0],actionId:"private",evidence:"A sailor replies, “Hidden answer.”",witnesses:["a"]});
  assert.deepEqual(JSON.parse(packet()!).dialogue.replies,[reply,acceptance]);
  assert.doesNotMatch(packet()!,/Secret orders|Hidden answer/);
  memory.actions.splice(-2);
  memory.scenes=[];
  rememberOpening(plan,memory,"A cracked lantern hangs from the rail.",["a"]);
  assert.doesNotMatch(packet()!,/cracked lantern/);
  memory.openingAccount!.witnesses=witnesses;
  assert.match(packet()!,/cracked lantern/);
  assert.deepEqual(JSON.parse(packet()!).defeated,[]);
  memory.actions[1].witnesses=witnesses;
  assert.deepEqual(JSON.parse(packet()!).defeated,[first]);
  assert.doesNotMatch(packet()!,/private title/);
  const move={...memory.actions[0],actionId:"errand",intent:"Bring the cups to the hall.",
    evidence:"Ada carries the cups to the hall. The steward thanks her."};
  memory.actions.push({...move,witnesses:["a"]});
  assert.deepEqual(JSON.parse(packet()!).witnessedMoves,[]);
  memory.actions.pop();
  memory.actions.push(move);
  assert.deepEqual(JSON.parse(packet()!).witnessedMoves,[{location:move.location,evidence:"Ada carries the cups to the hall."}]);
  assert.equal(JSON.parse(packet()!).consequence,route.consequence);
  assert.deepEqual(JSON.parse(packet()!).completedStations,[{
    location:plan.areas.find(a=>a.id===plan.preparation!.puzzles[0].areaId)!.name,
    outcome:"bypassed",evidence:"The door opens."}]);
  const station=plan.preparation!.puzzles[0];
  const location=plan.areas.find(a=>a.id===station.areaId)!.name;
  const operation="Ben pulls the handle. The door opens.";
  station.mechanics!.moves=[{at:0,action:"Pull the handle",effect:"advance",response:"The door opens."}];
  memory.mechanisms[0].outcome="solved";
  memory.actions.push({...move,location,actionId:"operate",playerId:"b",intent:"Pull the handle",evidence:operation,witnesses:["b"]});
  assert.equal(JSON.parse(packet()!).completedStations[0].operation,undefined);
  memory.actions.at(-1)!.witnesses=witnesses;
  memory.actions.push({...move,location,actionId:"look",intent:"Examine the vent",evidence:"Ada finds soot inside the vent."},
    {...move,location,actionId:"secret",intent:"Inspect the vault",evidence:"Ada sees a secret seal.",witnesses:["a"]});
  assert.equal(JSON.parse(packet()!).completedStations[0].operation,operation);
  const stationState=memory.mechanisms[0];
  station.mechanics!.moves=[
    {at:0,action:"Place the peg in the middle socket",effect:"advance",response:"An amber line appears."},
    {at:1,action:"Pull the handle",effect:"advance",response:"The door opens."}];
  stationState.setting=station.mechanics!.moves[0].action;
  stationState.progress="An amber line appears. The door opens.";
  const both=`Ben places the peg in the middle socket, then pulls the handle. ${stationState.progress}`;
  const operator=memory.actions.find(a=>a.actionId==="operate")!;
  operator.evidence=both;
  assert.equal(JSON.parse(packet()!).completedStations[0].operation,undefined);
  operator.intent="Place the peg in the middle socket and pull the handle.";
  assert.equal(JSON.parse(packet()!).completedStations[0].operation,both);
  operator.evidence=both.replace("Ben places","Ada places");
  assert.equal(JSON.parse(packet()!).completedStations[0].operation,undefined);
  operator.evidence=both;
  stationState.setting="Test the left socket";
  assert.equal(JSON.parse(packet()!).completedStations[0].operation,undefined);
  assert.deepEqual(JSON.parse(packet()!).inspections,[{location,evidence:"Ada finds soot inside the vent."}]);
  assert.doesNotMatch(packet()!,/secret seal/);
  assert.match(packet()!,/windows shatter/);
  assert.match(packet()!,/tow the ferry/);
  assert.match(packet()!,/sentries fall back/);
  assert.deepEqual(JSON.parse(packet()!).custody,[{item:"spare lamp",mode:"possession",holder:"ada"}]);
  assert.doesNotMatch(packet()!,/mason|unbroken|other choice|sealed note/);
  const quote=`${first} says, “I’ll bring the stranded families across.”`;
  memory.relationships=[
    ...["a","b"].map(hero=>({npc:0,hero,facet:"promise" as const,quote,witnesses})),
    ...["a","b"].map(hero=>({npc:0,hero,facet:"promise" as const,quote:"A private bargain.",witnesses:[hero]})),
    {npc:0,facet:"attitude",quote:`${first} says, “Ada offered me a hearing.”`,witnesses},
    {npc:0,facet:"fulfilled",quote:`${first} returns a borrowed spade.`,witnesses}
  ];
  memory.commitments=[{subject:"hidden-branch",phase:"dispatched",playerId:"a",witnesses,quote:"The runner leaves."}];
  const terms=JSON.parse(packet()!).earlierTerms;
  assert.deepEqual(terms.accounts.map((a:{kind:string})=>a.kind),["promise","reported offer","fulfilled"]);
  assert.deepEqual(terms.commitments,[{phase:"dispatched",quote:"The runner leaves."}]);
  assert.equal(packet()!.split("stranded families").length,2);
  assert.doesNotMatch(packet()!,/private bargain|hidden-branch/);
  memory.actions[0].witnesses=["a"];
  assert.equal(packet(),undefined);
  memory.actions[0].witnesses=witnesses;
  memory.actions.push({...memory.actions[0],actionId:"open",status:"deferred"});
  assert.equal(packet(),undefined);
});

test("a public finale credits meaningful work rather than a withdrawal or a private success",()=>{
  const brief={length:"one-off",oneOffHours:1,partyRange:{min:2,max:2}} as const;
  const plan=CampaignPlanSchema.parse({...mockScenario(brief).blueprint,ruleset:RULESET,...brief});
  const party=[{name:"Ada",playerId:"a"},{name:"Ben",playerId:"b"}] as Character[];
  const memory=emptyMemory();
  const shared={playerId:"a",location:plan.areas[0].name,witnesses:["a","b"]};
  memory.actions=[
    {...shared,actionId:"withdraw",intent:"Withdraw my action: open the gate",status:"resolved",evidence:"Ada withdraws her request."},
    {...shared,actionId:"private",intent:"Inspect the letter",status:"success",witnesses:["a"],evidence:"Ada learns the passphrase."},
    {...shared,actionId:"small",intent:"Inspect the rail",status:"resolved",evidence:"The rail is undamaged."},
    {...shared,actionId:"rescue",intent:"Raise the net",status:"success",evidence:"Ada raises the net and two swimmers climb out."}
  ];
  const text=turnBrief(plan,{currentAreaId:plan.areas[0].id,quests:[],revision:0,areas:[],paths:[],elapsedMinutes:0,
    exploration:[]},undefined,memory,party,true);
  const packet=JSON.parse(text.split("\n").at(-1)!);
  assert.deepEqual(packet.endingEvidence.contributions,[{hero:"Ada",evidence:memory.actions[3].evidence}]);
  assert.doesNotMatch(text,/passphrase/);
});

test("a hundred narrated actions carry an evacuation, a courier and a changing flood through the final choice", () => {
  const brief = { length: "one-off", oneOffHours: 1, partyRange: { min: 2, max: 2 } } as const;
  const plan = CampaignPlanSchema.parse({ ...mockScenario(brief).blueprint, ruleset: RULESET, ...brief });
  const party = [{name:"Ada",playerId:"a"},{name:"Ben",playerId:"b"}] as Character[];
  let play: CampaignPlay = { plan, session: { number:1,status:"active",decision:null },
    progress: { currentAreaId:"inn", visitedAreaIds:["inn"], travelledPaths:[], quests:[],
      revision:0, elapsedMinutes:0, exploration:[] }, narrative:emptyMemory() };
  let turn = 0;
  const act = (areaId:string, intent:string, result:string, notes: StoryUpdate = {}, won = false) => {
    const hero = party[turn % 2];
    const quote = `${hero.name} ${result}`;
    const before = play.progress!;
    play.progress = {...before, currentAreaId:areaId, elapsedMinutes:turn, revision:turn,
      visitedAreaIds:[...new Set([...before.visitedAreaIds, areaId])]};
    advanceDevelopments(play,before);
    const view = {areaId, location:plan.areas.find(a => a.id === areaId)!.name, witnesses:["a","b"]};
    const round = {party:true, actions:[{actionId:`turn-${turn}`,playerId:hero.playerId!,text:intent}],results:[]};
    const update = {...notes, outcomes:[{action:0,status:"resolved" as const,quote}]};
    assert.equal(checkStoryUpdate(update,quote,plan,play.narrative,view,[...settledPuzzles(play.narrative,play.progress)],
      party,[intent],[hero.playerId!]),null,quote);
    const memory = play.narrative = rememberScene(play.narrative,view,quote,update,[],plan);
    trackActions(memory,view.location,round,update.outcomes,undefined,false,false,view.witnesses,[hero.name]);
    branchEffects(plan,memory,view,round,update.outcomes);
    memory.finale ??= achieved(plan,view,round,update.outcomes,undefined,won,[hero.name],play.progress.revision);
    play = CampaignPlaySchema.parse(JSON.parse(JSON.stringify(play)));
    assert.equal(play.narrative?.actions?.find(a => a.actionId === `turn-${turn}`)?.evidence,quote);
    turn++;
  };
  act("inn","Ask the ferryman to warn the mill","hears the ferryman agree: “I’ll warn the mill.”");
  act("inn","Send the ferryman to the mill","waves from the dock. The ferryman leaves with the warning.");
  for (let i=1;i<=32;i++) {
    const name = `House ${i}`;
    const depth = `The water is ${i} inches deep at the dock.`;
    act("marsh","Check the dock",`reads the gauge. ${depth}`,{world:[{subject:"Dock depth",quote:depth}]});
    const signal = `${name} signals for a ferry.`;
    act("marsh",`Inspect ${name}`,`sees a lantern flash. ${signal}`,{world:[{subject:name,quote:signal}]});
    const safe = `${name} is empty; the family is upstairs at the inn.`;
    act("inn",`Help the family from ${name}`,`guides the family up the stairs. ${safe}`,{world:[{subject:name,quote:safe}]});
    assert.deepEqual(play.narrative?.world?.find(f => f.subject === name)?.history,[signal]);
  }
  assert.equal(play.narrative?.commitments?.[0].phase,"dispatched");
  const intent = "Slide the peg to the reed";
  const puzzle = preparedMove(plan,"bell",intent,new Set())!;
  act("bell",intent,`slides the peg to the reed. ${puzzle.quote}`,{puzzle});
  assert.equal(play.narrative?.commitments?.[0].phase,"fulfilled");
  assert.equal(play.narrative?.world?.find(f => f.subject === "Dock depth")?.version,32);
  assert.equal(play.narrative?.finale,undefined);
  act("bell","Free the clapper","frees the clapper. The bell rings.",{},true);
  assert.equal(turn,100);
  assert.equal(endingError(play,play.progress!,["climax"],"completed",0,"The bell rings.",true),null);
});

test("300 turns: persisted changes, split discoveries and an interrupted promise survive repeated visits", async t => {
  process.env.DB_PATH = join(tmpdir(), `story-endurance-${randomUUID()}.db`);
  const db = await import("../src/db");
  const id = randomUUID(), now = new Date().toISOString();
  db.insertCampaign({ id, name: "Endurance", summary: "", joinCode: "LONG", setting: "", tone: "", premise: "",
    createdAt: now, updatedAt: now }, null);
  const brief = { length: "one-off", oneOffHours: 1, partyRange: { min: 2, max: 2 } } as const;
  const plan = CampaignPlanSchema.parse({ ...mockScenario(brief).blueprint, ...brief, ruleset: RULESET });
  let play: CampaignPlay = { plan, session: { number: 1, status: "active", decision: null },
    progress: { currentAreaId: "inn", visitedAreaIds: ["inn","marsh"], travelledPaths: [], quests: [],
      revision: 0, elapsedMinutes: 0, exploration: [] }, narrative: emptyMemory() };
  const elapsed: number[] = [];
  const sizes: number[] = [];
  const packet = (witnesses: string[]) => turnBrief(plan, { currentAreaId: "inn", quests: [], revision: 0,
    areas: [], paths: [], elapsedMinutes: 0, exploration: [] }, { location: "Drowned Lantern", playerIds: witnesses },
    play.narrative, [], false, [{ playerId: "a", text: "Inspect the compass" }]);
  for (let i = 0; i < 300; i++) {
    const area = plan.areas[i % 2];
    const view = { areaId: area.id, location: area.name, witnesses: i % 7 ? ["a","b"] : ["a"] };
    const quote = i ? `Marker ${i} is above the water.` : "A hidden compass points east.";
    const memory = play.narrative = rememberScene(play.narrative, view, quote, {
      world: [{ subject: i ? `Marker ${i}` : "Compass", quote }], fact: quote });
    trackActions(memory, view.location, { party: false, actions: [{ actionId: `a-${i}`, playerId: "a",
      text: i ? `Read marker ${i}` : "Return the compass" }], results: [] },
      i ? [{ action: 0, status: "resolved", quote }] : undefined, undefined, !i, false, view.witnesses);
    Object.assign(play.progress!, { currentAreaId: area.id, elapsedMinutes: i, revision: i });
    const start = performance.now();
    db.saveCampaignPlay(id, play);
    elapsed.push(performance.now() - start);
    if (i % 25 === 24) play = CampaignPlaySchema.parse(db.getCampaignPlay(id));
    sizes.push(packet(["a","b"]).length);
  }
  assert.equal(play.narrative?.actions?.length, 300);
  assert.equal(play.narrative?.actions?.find(a => a.actionId === "a-0")?.status, "interrupted");
  assert.match(packet(["a"]), /hidden compass points east/);
  for(const seats of [["b"],["a","b"]]) {
    assert.match(packet(seats),/hidden compass points east/);
    assert.doesNotMatch(packet(seats),/Return the compass/);
  }
  assert.ok(sizes.at(-1)! < sizes[50] + 1500);
  t.diagnostic(JSON.stringify({ saveP95Ms: elapsed.sort((a,b) => a-b)[284], maxBriefChars: Math.max(...sizes),
    savedBytes: Buffer.byteLength(JSON.stringify(play)) }));
});
