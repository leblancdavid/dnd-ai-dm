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
  // Ordinary story inspections introduce a feature without requiring a survey.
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
  const narration=seen.messages.flatMap(m=>m.narration??[]).join(" ");
  assert.match(narration,/star biscuit tin/,JSON.stringify([seen.messages.at(-1)?.content,seen.play.session.decision?.question]));
  assert.ok(seen.play.session.decision?.nearby?.options.some(o=>o.action==="open"));
  await answer(seen.play.session.decision!.id,nextHero,{kind:"explore",action:"look"});
  const returned=await view(tokens.get(start.waitingPlayerIds[0]));
  const observation=getCampaignPlay(bakery.state.campaign.id).plan!.nearby![0].details[0].finding;
  assert.ok(returned.messages.at(-1)?.content.includes(observation));
  const restored=await api<SessionResponse>("/api/campaigns/import",undefined,
    await api<object>("/api/table/export",bakery.token));
  assert.ok(restored.state.messages.at(-1)?.content.includes(observation));
  const importedPlay=getCampaignPlay(restored.state.campaign.id);
  assert.deepEqual(replayGraph(importedPlay.storyEvents!),graphSnapshot(importedPlay));
  assert.ok(importedPlay.storyEvents!.flatMap(e=>e.changes).some(c=>c.playerId));
  assert.ok(importedPlay.storyEvents!.flatMap(e=>e.changes).every(c=>!c.playerId ||
    restored.state.players.some(p=>p.id===c.playerId)));
  assert.ok(!("storyEvents" in returned.play));
  assert.deepEqual(restored.state.play.session.decision?.nearby?.options.map(o=>o.action),
    returned.play.session.decision?.nearby?.options.map(o=>o.action));
  // Simulate a saved, travel-only prompt after the other opening leads were heard.
  const old=getCampaignPlay(bakery.state.campaign.id);
  const here=old.plan!.areas[0],prior=old.session.decision!;
  const exit="Travel to Chimney Walk";
  here.observations=here.observations!.filter(o=>o.factId!=="ladder");
  for(const o of here.observations.slice(0,2)) (old.narrative!.ledger??=[]).push({
    kind:"discovery",areaId:here.id,quote:o.finding,subject:o.subjects[0],factId:o.factId,
    witnesses:[nextHero,start.waitingPlayerIds[0]]});
  prior.suggestions=[exit];
  prior.suggestionChecks=[null];
  saveCampaignPlay(bakery.state.campaign.id,old);
  const recoveredMenu=(await view(tokens.get(prior.partyPlayerIds[0]))).play.session.decision!;
  assert.equal(recoveredMenu.id,prior.id);
  assert.equal(recoveredMenu.suggestions[0],exit);
  assert.match(recoveredMenu.suggestionTravelHints![0]!,/roof/);
  assert.ok(recoveredMenu.suggestions.some(s=>s.includes("hook")),JSON.stringify(recoveredMenu.suggestions));
  const ladder=recoveredMenu.suggestions.indexOf("Inspect the iron ladder");
  assert.ok(ladder>0,JSON.stringify(recoveredMenu.suggestions));
  await answer(prior.id,prior.partyPlayerIds[0],{kind:"suggestion",index:ladder});
  await new Promise(resolve=>setImmediate(resolve));
  const inspected=getCampaignPlay(bakery.state.campaign.id);
  assert.ok(inspected.narrative!.ledger!.some(e=>e.factId==="ladder"));
  assert.equal(inspected.progress!.currentAreaId,here.id);
  assert.ok(inspected.session.decision!.suggestions.some(s=>s.includes("hook")));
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
