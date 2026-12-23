import test from "node:test";
import assert from "node:assert/strict";
import {type SessionResponse,type TableState,type AnswerDecisionInput} from "@dnd/shared";

test("nearby choices preserve the shared prompt, checks and secrets across an archive",async t=>{
  Object.assign(process.env,{DM_MODE:"openai",OPENAI_API_KEY:"offline-test",LOREKEEPER_NO_LISTEN:"1",LOG_LEVEL:"silent",DB_PATH:":memory:",
    SCENE_IMAGE_AUTO_GENERATE:"false",PLAYTHROUGH_LOG_DIR:""});
  const network=t.mock.method(globalThis,"fetch",async()=>new Response("offline",{status:400}));
  t.mock.method(Math,"random",()=>.98);
  const {app}=await import("../src/index");
  const {getCampaignPlay,saveCampaignPlay}=await import("../src/db");
  const {graphSnapshot,replayGraph}=await import("../src/story-graph");
  t.after(async()=>{await app.close();});
  async function api<T>(url:string,token?:string,payload?:object,expected?:number){
    const r=await app.inject({url,method:/\/(session|party-scenes|disruptive-actions)$/.test(url)?"PATCH":payload?"POST":"GET",payload,
      headers:token?{authorization:`Bearer ${token}`}:{}});
    assert.ok(expected?r.statusCode===expected:r.statusCode<300,`${url}: ${r.statusCode} ${r.body.slice(0,300)}`);
    return r.json() as T;
  }
  const host=await api<SessionResponse>("/api/campaigns",undefined,{preparedAdventure:"ready-gingerbread-uprising",
    storyLanguage:"children",levelRange:{min:3,max:3},oneOffHours:2});
  const tokens=new Map<string,string>();
  for(const name of ["Ada","Ben","Kit","Eve"]){
    const seat=await api<SessionResponse>("/api/join",undefined,{name,code:host.state.campaign.joinCode});
    await api("/api/table/characters",seat.token,{name,ancestry:"Human",className:"fighter"});
    tokens.set(seat.state.me.id,seat.token);
  }
  await api("/api/table/session",host.token,{status:"active"});
  const view=(token=host.token)=>api<TableState>("/api/table",token);
  const answer=(id:string,player:string,input:AnswerDecisionInput,expected?:number)=>
    api(`/api/table/decisions/${id}/answer`,tokens.get(player),input,expected);
  const saved=()=>getCampaignPlay(host.state.campaign.id);
  const room=saved().plan!.nearby![0];
  const d=(await view()).play.session.decision!;
  const [a,b,c]=d.waitingPlayerIds;
  const player=await view(tokens.get(a));
  assert.deepEqual(player.play.session.decision?.nearby?.options.map(o=>o.action),["look"]);
  assert.ok(!JSON.stringify(player.play.session.decision).includes(room.cache!.subject));
  assert.ok(!JSON.stringify(player).includes(room.cache!.trap!.mechanism));
  assert.ok(!JSON.stringify(player).includes(room.details[0].finding));
  assert.ok(!JSON.stringify(player).includes(saved().plan!.prepared!.conversationCoda!.text));
  await answer(d.id,a,{kind:"explore",action:"mirror"},409);
  await answer(d.id,a,{kind:"explore",action:"reconsider"},409);
  await answer(d.id,a,{kind:"explore",action:"disarm"},409);
  await answer(d.id,a,{kind:"explore",action:"open"},409);
  await answer(d.id,a,{kind:"explore",action:"look"});
  await answer(d.id,b,{kind:"suggestion",index:0},409);
  await answer(d.id,b,{kind:"explore",action:"look"});
  await answer(d.id,c,{kind:"pass"});
  const after=await view();
  assert.equal(after.messages.at(-1)!.content.split(room.details[0].finding).length,2);
  assert.ok(after.messages.at(-1)!.narration?.join(" ").includes(room.cache!.warning));
  const next=after.play.session.decision!;
  assert.deepEqual(next.suggestions,d.suggestions);
  await answer(next.id,a,{kind:"explore",action:"detail0"},409);
  const custom={kind:"custom" as const,content:`I carefully examine the ${room.cache!.subject}.`};
  await answer(next.id,b,custom,409);
  await api("/api/table/disruptive-actions",host.token,{disruptiveActions:"redirect"});
  await answer(next.id,a,{kind:"explore",action:"open"});
  await answer(next.id,b,custom);
  await answer(next.id,c,{kind:"explore",action:"inspect"});
  const roll=(await view()).play.session.decision!;
  assert.deepEqual(roll.waitingPlayerIds,[b,c]);
  await answer(roll.id,c,{kind:"roll"});
  await answer(roll.id,c,{kind:"roll"},403);
  const backup=await api<object>("/api/table/export",host.token);
  const copy=await api<SessionResponse>("/api/campaigns/import",undefined,backup);
  const copied=getCampaignPlay(copy.state.campaign.id).session.decision!;
  assert.ok(copied.nearbyReturn);
  assert.equal(copied.skillCheck?.round.results.length,1);
  assert.ok(!tokens.has(copied.playerId!));
  const imported=getCampaignPlay(copy.state.campaign.id).progress!.nearby![0];
  assert.ok(imported.knowledge?.[0].witnesses.includes(copied.playerId!));
  await answer(roll.id,b,{kind:"roll"});
  assert.equal(saved().progress?.nearby?.[0].status,"understood");
  const warning=(await view()).play.session.decision!;
  assert.ok(warning.nearby?.options.some(o=>o.action==="bypass"));
  await answer(warning.id,a,{kind:"explore",action:"open"});
  await answer(warning.id,b,{kind:"explore",action:"bypass"});
  await answer(warning.id,c,{kind:"nothing"});
  assert.equal(saved().progress?.nearby?.[0].status,"bypassed");
  const done=(await view()).play.session.decision!;
  assert.deepEqual(done.suggestions,d.suggestions);
  await answer(done.id,a,{kind:"explore",action:"open"},409);
  const locations=saved().plan!.areas;
  const away=[...tokens.keys()].filter(id=>id!==a && id!==b);
  await api("/api/table/party-scenes",host.token,[{location:locations[1].name,playerIds:[a,b]},
    {location:locations[0].name,playerIds:away}]);
  const split=(await view(tokens.get(a))).play.session.decision!;
  assert.ok(split.nearby);
  assert.equal((await view(tokens.get(c))).play.session.decision?.nearby,undefined);
  await answer(split.id,c,{kind:"explore",action:"detail0"},403);
  await answer(split.id,a,{kind:"explore",action:"look"});
  await answer(split.id,b,{kind:"pass"});
  const local=(await view(tokens.get(a))).messages.at(-1)!;
  assert.equal(local.privateTo,undefined);
  const remote=await view(tokens.get(c));
  assert.ok(remote.messages.some(m=>m.id===local.id && m.content===local.content));
  assert.equal(remote.play.session.decision?.nearby,undefined);
  assert.equal(remote.play.progress.currentAreaId,locations[0].id);
  // Unrelated inspections leave the optional container behind Look around.
  const bakery=await api<SessionResponse>("/api/campaigns",undefined,{preparedAdventure:"ready-missing-christmas-star",
    storyLanguage:"children",levelRange:{min:3,max:3},oneOffHours:1,decisionLeaderLimit:"individual"});
  for(const name of ["Cora","Ben"]){
    const seat=await api<SessionResponse>("/api/join",undefined,{name,code:bakery.state.campaign.joinCode});
    await api("/api/table/characters",seat.token,{name,ancestry:"Human",className:"fighter"});
    tokens.set(seat.state.me.id,seat.token);
  }
  await api("/api/table/session",bakery.token,{status:"active"});
  const start=(await view(bakery.token)).play.session.decision!;
  const index=start.suggestions.indexOf("Inspect the black specks");
  assert.ok(index>=0);
  for(const id of start.waitingPlayerIds) await answer(start.id,id,{kind:"suggestion",index});
  await new Promise(resolve=>setImmediate(resolve));
  const nextHero=(await view(bakery.token)).play.session.decision!.waitingPlayerIds[0];
  assert.notEqual(nextHero,start.waitingPlayerIds[0]);
  const seen=await view(tokens.get(nextHero));
  const expanded=seen.play.session.decision!.suggestions;
  assert.ok(expanded.length>4 && expanded.includes("Inspect the iron ladder"),JSON.stringify(expanded));
  assert.ok(expanded.some(label=>label.includes("hook")));
  assert.ok(!expanded.includes("Inspect the black specks"));
  const narration=seen.messages.flatMap(m=>m.narration??[]).join(" ");
  assert.doesNotMatch(narration,/star biscuit tin/);
  assert.deepEqual(seen.play.session.decision?.nearby?.options.map(o=>o.action),["look"]);
  await answer(seen.play.session.decision!.id,nextHero,{kind:"explore",action:"open"},409);
  const old=getCampaignPlay(bakery.state.campaign.id);
  await answer(seen.play.session.decision!.id,nextHero,{kind:"explore",action:"look"});
  const returned=await view(tokens.get(start.waitingPlayerIds[0]));
  const observation=getCampaignPlay(bakery.state.campaign.id).plan!.nearby![0].details[0].finding;
  assert.ok(returned.messages.at(-1)?.content.includes(observation));
  assert.match(returned.messages.at(-1)!.content,/star biscuit tin/);
  assert.match(observation,/undisturbed/);
  assert.doesNotMatch(observation,/hook|wool/);
  assert.ok(returned.play.session.decision?.nearby?.options.some(o=>o.action==="open"));
  const restored=await api<SessionResponse>("/api/campaigns/import",undefined,
    await api<object>("/api/table/export",bakery.token));
  assert.ok(restored.state.messages.at(-1)?.content.includes(observation));
  assert.deepEqual(restored.state.play.session.decision!.suggestions,expanded);
  const importedPlay=getCampaignPlay(restored.state.campaign.id);
  assert.ok(old.authoring?.bible.story);
  assert.deepEqual(importedPlay.authoring,old.authoring);
  assert.ok(!JSON.stringify(seen).includes(old.authoring.bible.withoutHeroes));
  assert.ok(!("authoring" in seen.play));
  assert.deepEqual(replayGraph(importedPlay.storyEvents!),graphSnapshot(importedPlay));
  assert.ok(importedPlay.storyEvents!.flatMap(e=>e.changes).some(c=>c.playerId));
  assert.ok(importedPlay.storyEvents!.flatMap(e=>e.changes).every(c=>!c.playerId ||
    restored.state.players.some(p=>p.id===c.playerId)));
  assert.ok(!("storyEvents" in returned.play));
  assert.deepEqual(restored.state.play.session.decision?.nearby?.options.map(o=>o.action),
    returned.play.session.decision?.nearby?.options.map(o=>o.action));
  // Simulate an older four-choice save with no room for the new lead.
  const here=old.plan!.areas[0],prior=old.session.decision!;
  const exit="Travel to Chimney Walk";
  here.observations=here.observations!.filter(o=>o.factId!=="ladder");
  prior.suggestions=[exit,...here.observations.filter(o=>!o.requires && o.factId!=="first-inspection").map(o=>o.commands![0])];
  assert.equal(prior.suggestions.length,4);
  prior.suggestionChecks=prior.suggestions.map(()=>null);
  saveCampaignPlay(bakery.state.campaign.id,old);
  const recoveredMenu=(await view(tokens.get(prior.partyPlayerIds[0]))).play.session.decision!;
  assert.equal(recoveredMenu.id,prior.id);
  assert.equal(recoveredMenu.suggestions[0],exit);
  assert.match(recoveredMenu.suggestionTravelHints![0]!,/roof/);
  assert.ok(recoveredMenu.suggestions.some(s=>s.includes("hook")),JSON.stringify(recoveredMenu.suggestions));
  const ladder=recoveredMenu.suggestions.indexOf("Inspect the iron ladder");
  assert.ok(ladder>=4,JSON.stringify(recoveredMenu.suggestions));
  await answer(prior.id,prior.partyPlayerIds[0],{kind:"suggestion",index:ladder});
  await new Promise(resolve=>setImmediate(resolve));
  const inspected=getCampaignPlay(bakery.state.campaign.id);
  assert.ok(inspected.narrative!.ledger!.some(e=>e.factId==="ladder"));
  const glimpse=inspected.plan!.nearby![0].cache!.glimpse!.line;
  const linked=await view(tokens.get(inspected.session.decision!.partyPlayerIds[0]));
  assert.ok(linked.messages.at(-1)?.narration?.join(" ").includes(glimpse),linked.messages.at(-1)?.content);
  assert.ok(linked.play.session.decision?.nearby?.options.some(o=>o.action==="open"));
  assert.equal(inspected.progress!.currentAreaId,here.id);
  assert.ok(inspected.session.decision!.suggestions.some(s=>s.includes("hook")));
  const bakeryTurn=()=>getCampaignPlay(bakery.state.campaign.id).session.decision!;
  async function choose(label:string) {
    const turn=bakeryTurn(),index=turn.suggestions.indexOf(label);
    assert.ok(index>=0,JSON.stringify(turn.suggestions));
    await answer(turn.id,turn.partyPlayerIds[0],{kind:"suggestion",index});
    await new Promise(resolve=>setImmediate(resolve));
    return turn.partyPlayerIds[0];
  }
  const hookFinder=await choose("Inspect the iron hook");
  const retry=getCampaignPlay(bakery.state.campaign.id);
  const woolFinder=retry.session.decision!.partyPlayerIds[0];
  assert.notEqual(hookFinder,woolFinder);
  const {guidedRecovery,trackActions}=await import("../src/story-state");
  const witnesses=[hookFinder,woolFinder],text="Inspect the red wool";
  assert.ok(retry.session.decision!.suggestions.includes(text));
  trackActions(retry.narrative!,here.name,{party:true,actions:[{actionId:"wool",playerId:woolFinder,text}],results:[]},
    [{action:0,status:"deferred",quote:"The request is still unresolved."}],undefined,false,false,witnesses);
  const recovery=guidedRecovery(retry.narrative!,here.name,witnesses,[woolFinder])!;
  const retryId=retry.session.decision!.id;
  retry.session.decision={id:retryId,answers:[],partyPlayerIds:[],playerId:woolFinder,question:recovery.question,
    suggestions:recovery.suggestions,suggestionChecks:recovery.suggestionChecks};
  saveCampaignPlay(bakery.state.campaign.id,retry);
  await answer(retryId,woolFinder,{kind:"suggestion",index:0});
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(getCampaignPlay(bakery.state.campaign.id).narrative!.actions?.find(a=>a.actionId==="wool")?.status,"resolved");
  assert.ok(getCampaignPlay(bakery.state.campaign.id).narrative!.ledger?.some(e=>e.factId==="closer-look"),bakeryTurn()?.question);
  const leaderId=await choose(exit);
  const invite=bakeryTurn();
  await api(`/api/table/decisions/${invite.id}/follow`,tokens.get(invite.rotation!.followerIds[0]),{leaderId});
  const study="Investigate the brass feather";
  const take="Take the brass feather";
  assert.ok(!bakeryTurn().suggestions.includes(take));
  assert.ok(!bakeryTurn().suggestions.includes(study));
  const finder=await choose("Inspect the soot");
  const firstFeather=(await view(bakery.token)).messages.at(-1)!.content;
  assert.match(firstFeather,/chimney rim/);
  assert.doesNotMatch(firstFeather,/Pip|Dotti|clockwork heart/);
  assert.ok(bakeryTurn().suggestions.includes(study));
  await choose("Inspect the chimney pots");
  assert.match((await view(bakery.token)).messages.at(-1)!.content,/Warm air rises freely/);
  assert.ok(!bakeryTurn().suggestions.includes("Inspect the chimney pots"));
  await choose("Read the record");
  const investigator=await choose(study);
  assert.notEqual(investigator,finder);
  const pending=bakeryTurn();
  assert.equal(pending.playerId,investigator);
  assert.ok(pending.skillCheck && "skill" in pending.skillCheck.check);
  assert.equal(pending.skillCheck.check.skill,"investigation");
  await answer(pending.id,investigator,{kind:"roll"});
  await new Promise(resolve=>setImmediate(resolve));
  assert.ok(!bakeryTurn().suggestions.includes(study));
  const feather=(await view(bakery.token)).messages.at(-1)!.content;
  assert.match(feather,/tiny hinge/);
  assert.doesNotMatch(feather,/Pip|left wing|Dotti/);
  const carrier=await choose(take);
  assert.deepEqual((await view(tokens.get(carrier))).play.progress.carriedClues,["brass feather"]);
  assert.equal((await view(tokens.get(carrier===finder?investigator:finder))).play.progress.carriedClues,undefined);
  const custody=()=>getCampaignPlay(bakery.state.campaign.id).narrative!.custody?.find(c=>c.item==="brass feather");
  assert.equal(custody()?.holderId,(await view(bakery.token)).characters.find(h=>h.playerId===carrier)!.id);
  assert.ok(!bakeryTurn().suggestions.includes(take));
  const guide=await choose("Travel to Hearth Workshop");
  const invitation=bakeryTurn();
  await api(`/api/table/decisions/${invitation.id}/follow`,tokens.get(invitation.rotation!.followerIds[0]),{leaderId:guide});
  assert.deepEqual(bakeryTurn().suggestions,["Ask Dotti what happened","Inspect the lantern"]);
  await choose("Inspect the lantern");
  const screen=(await view(bakery.token)).messages.at(-1)!;
  assert.match(screen.narration!.join(" "),/old carol makes sense/);
  assert.doesNotMatch(screen.content,/right socket|Pip|brass feather/);
  await choose("Read the letter");
  assert.ok(!bakeryTurn().suggestions.includes("Read the letter"));
  await choose("Read the reply");
  await choose("Examine the tabs");
  const positions=["left","middle","right"].map(s=>`Press the ${s} tab`);
  assert.deepEqual(bakeryTurn().suggestions.slice(0,3),positions);
  const hand="Hand the brass feather to Dotti";
  assert.ok(!bakeryTurn().suggestions.includes(hand));
  await choose("Ask Dotti what happened");
  for(const id of [investigator,finder]) {
    const introduction=(await view(tokens.get(id))).messages.at(-1)!;
    assert.match(introduction.content,/brass bird is Pip.*gap in Pip’s left wing/s);
    assert.match(introduction.content,/tore his wing on the icy rim.*heart needs sunfire/s);
    assert.doesNotMatch(introduction.content,/explains the glint/);
    assert.match(introduction.narration!.join(" "),/same two bright arcs as the brass feather/);
  }
  assert.deepEqual(bakeryTurn().suggestions.slice(0,3),positions);
  if(bakeryTurn().partyPlayerIds[0]===carrier) {
    await choose(hand);
    assert.equal(custody()?.holder,"dotti");
  } else assert.ok(!bakeryTurn().suggestions.includes(hand));
  // Older sessions sometimes retained only the note after the conversation.
  const interrupted=getCampaignPlay(bakery.state.campaign.id);
  const oldMenu=interrupted.session.decision!;
  oldMenu.suggestions=["Read the note"];
  oldMenu.suggestionChecks=[null];
  delete oldMenu.operations;
  saveCampaignPlay(bakery.state.campaign.id,interrupted);
  const resumed=bakeryTurn();
  assert.equal(resumed.id,oldMenu.id);
  assert.equal(resumed.suggestions[0],"Read the note");
  for(const label of positions) assert.equal(resumed.operations?.[resumed.suggestions.indexOf(label)]?.kind,"device");
  await choose("Read the note");
  if(custody()?.holder!=="dotti") await choose(hand);
  assert.equal(custody()?.holder,"dotti");
  assert.equal((await view(tokens.get(carrier))).play.progress.carriedClues,undefined);
  const {keepsakeCoda,victoryDecision,preparedEnding,objectiveError}=await import("../src/story-state");
  const delivery=getCampaignPlay(bakery.state.campaign.id);
  assert.match(keepsakeCoda(delivery.plan!,delivery.narrative!,witnesses)??"",/feather you brought back/);
  assert.equal(keepsakeCoda(delivery.plan!,delivery.narrative!,[...witnesses,"absent"]),undefined);
  {
    const {achieved}=await import("../src/story-director");
    const {objectivePassage}=await import("../src/story-intent");
    const {sceneBlueprint}=await import("../src/turn-brief");
    const plan=delivery.plan!,progress=delivery.progress!,memory=structuredClone(delivery.narrative!);
    const room=plan.areas.find(a=>a.id===progress.currentAreaId)!;
    const menu=(ids=witnesses)=>victoryDecision(plan,memory,["climax"],progress,true,ids)!;
    const objective=plan.mainStory.climax!.routes![2].objective!;
    const text=objective.commands[0],quote=objectivePassage(text,objective,"Ada")!;
    assert.deepEqual(menu().suggestions,plan.mainStory.climax!.routes!.map(r=>r.objective!.commands[0]));
    assert.match(menu().question,/songs.*midnight ride.*feather you returned/);
    assert.doesNotMatch(menu([...witnesses,"absent"]).question,/bellows/);
    const visibleProgress=(await view(bakery.token)).play.progress;
    const options=(ids:string[])=>JSON.stringify(sceneBlueprint(plan,visibleProgress,undefined,"",plan.encounters,memory,true,ids).mainStory);
    assert.match(options(witnesses),/Connect the feather to the bellows/);
    assert.doesNotMatch(options([...witnesses,"absent"]),/Connect the feather to the bellows/);
    const round={party:true,actions:[{playerId:carrier,text,actionId:"signal"}],results:[]};
    const results=[{action:0,status:"resolved" as const,quote}];
    const check=()=>objectiveError({...delivery,narrative:memory},room.id,["climax"],true,round,results,["Ada"],witnesses);
    assert.equal(check(),null);
    const saved=memory.custody;
    memory.custody=[];
    assert.equal(menu().suggestions.length,2);
    assert.match(check()!,/not available/);
    const earn=()=>achieved(plan,{areaId:room.id,location:room.name,witnesses},round,results,undefined,true,["Ada"],progress.revision,memory);
    assert.equal(earn(),undefined);
    memory.custody=saved;
    memory.finale=earn();
    trackActions(memory,room.name,round,results,undefined,false,false,witnesses,["Ada"]);
    const close=()=>preparedEnding({...delivery,narrative:memory},progress,["climax"],true,witnesses);
    assert.match(close()?.epilogue??"",/split reed.*Grandad.*children sail/s);
    memory.custody=[];
    assert.equal(close(),undefined);
  }
  await choose("Ask Dotti about sunfire");
  assert.match((await view(bakery.token)).messages.at(-1)!.content,/caught sunshine/);
  assert.deepEqual(bakeryTurn().suggestions.slice(0,3),positions);
  await choose(positions[2]);
  assert.ok(bakeryTurn().suggestions.includes("Face the soot sprites"));
  await choose("Lure the sprites into the ash bucket");
  assert.equal(getCampaignPlay(bakery.state.campaign.id).narrative?.containedEncounter,delivery.plan!.mainStory.climax!.encounterIndex);
  assert.match(bakeryTurn().question,/danger has passed/);
  await choose("Connect the feather to the bellows");
  assert.equal(getCampaignPlay(bakery.state.campaign.id).progress?.quests[0].status,"completed");
  const market=await api<SessionResponse>("/api/campaigns",undefined,{preparedAdventure:"ready-gingerbread-uprising",
    storyLanguage:"children",levelRange:{min:3,max:3},oneOffHours:2});
  for(const name of ["Dara","Miro"]){
    const seat=await api<SessionResponse>("/api/join",undefined,{name,code:market.state.campaign.joinCode});
    await api("/api/table/characters",seat.token,{name,ancestry:"Human",className:"fighter"});
    tokens.set(seat.state.me.id,seat.token);
  }
  await api("/api/table/session",market.token,{status:"active"});
  for(const action of ["look","open","open"] as const) {
    const active=(await view(market.token)).play.session.decision!;
    if(!active.nearby?.options.some(o=>o.action===action)) break;
    for(const id of active.waitingPlayerIds) await answer(active.id,id,{kind:"explore",action});
  }
  const triggered=getCampaignPlay(market.state.campaign.id);
  assert.equal(triggered.progress!.nearby![0].status,"triggered");
  const recovered=await api<SessionResponse>("/api/campaigns/import",undefined,
    await api<object>("/api/table/export",market.token));
  const roundtrip=getCampaignPlay(recovered.state.campaign.id);
  assert.equal(roundtrip.progress!.nearby![0].triggeredAt,0);
  assert.deepEqual(replayGraph(roundtrip.storyEvents!),graphSnapshot(roundtrip));
  assert.equal(network.mock.callCount(),0);
});
