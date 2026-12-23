import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {tmpdir} from "node:os";
import path from "node:path";
import test from "node:test";
import {EventSourceParserStream} from "eventsource-parser/stream";
import {CHRISTMAS_ADVENTURES,type SessionResponse,type TableState} from "@dnd/shared";

Object.assign(process.env,{DM_MODE:"mock",LOREKEEPER_NO_LISTEN:"1",LOG_LEVEL:"silent",
  SCENE_IMAGE_AUTO_GENERATE:"false",DB_PATH:path.join(tmpdir(),`individual-${randomUUID()}.sqlite`)});

test("individual exploration keeps one rotation, consent and private preparation across locations",async t=>{
  const {app}=await import("../src/index");
  const origin=await app.listen({host:"127.0.0.1",port:0});
  const stream=new AbortController();
  t.after(async()=>{stream.abort();await app.close();});
  async function api<T>(method:"GET"|"PATCH"|"POST"|"PUT",url:string,token?:string,body?:object,status?:number):Promise<T>{
    const r=await app.inject({method,url,headers:token?{authorization:`Bearer ${token}`}:{},payload:body});
    assert.ok(status?r.statusCode===status:r.statusCode<400,`${url}: ${r.statusCode} ${r.body.slice(0,300)}`);
    return r.body?r.json():undefined as T;
  }
  const host=await api<SessionResponse>("POST","/api/campaigns",undefined,{preparedAdventure:CHRISTMAS_ADVENTURES[0].id,
    oneOffHours:1,levelRange:{min:3,max:3},storyLanguage:"children",decisionLeaderLimit:"individual"});
  const read=(token=host.token)=>api<TableState>("GET","/api/table",token);
  const tokens=new Map<string,string>();
  for(const name of ["Ada","Ben","Cal","Dee"]){
    const player=await api<SessionResponse>("POST","/api/join",undefined,{name,code:host.state.campaign.joinCode});
    await api("POST","/api/table/characters",player.token,{name,ancestry:"Human",className:"fighter"});
    tokens.set(player.state.me.id,player.token);
  }
  const [a,b,c,d]=[...tokens.keys()];
  await api("PATCH","/api/table/session",host.token,{status:"active"});
  const first=await read();
  const [from,to]=first.plan!.areas;
  assert.deepEqual(first.play.session.decision?.playerIds,[a]);
  const travel=`Travel to ${to.name}`;
  await api("PATCH","/api/table/story-detail",host.token,{storyDetail:"rich"});
  await api("POST","/api/table/decisions",host.token,{playerId:null,question:"Which way?",suggestions:[travel,"Listen"]});
  const prompt=async()=> (await read()).play.session.decision!;
  const answer=async(id:string,input:object,status=202)=>api("POST",`/api/table/decisions/${(await prompt()).id}/answer`,tokens.get(id),input,status);
  const turn=await prompt();
  assert.equal(turn.rotation,undefined);
  await answer(b,{kind:"pass"},403);
  assert.equal((await read(tokens.get(c))).play.session.decision?.question,null);
  const follow=(id:string,player:string,leaderId:string|null,status=202)=>
    api("POST",`/api/table/decisions/${id}/follow`,tokens.get(player),{leaderId},status);
  await follow(turn.id,c,a,403);
  await answer(a,{kind:"suggestion",index:0});
  const invitation=(await read(tokens.get(c))).play.session.decision!;
  assert.deepEqual(invitation.rotation?.waitingFollowerIds,[b,c,d]);
  assert.deepEqual(invitation.rotation?.groups?.map(g=>g.destination),[to.name,null]);
  assert.deepEqual(invitation.suggestions,[]);
  await follow(turn.id,a,a,403);
  await follow(turn.id,c,a);
  await follow(turn.id,c,null,409);
  assert.equal((await read(tokens.get(c))).play.progress.currentAreaId,from.id);
  const consent=await api<object>("GET","/api/table/export",host.token);
  const copy=await api<SessionResponse>("POST","/api/campaigns/import",undefined,consent);
  const {getCampaignPlay,getCharacters}=await import("../src/db");
  const {preparedAnswer,previewTurn}=await import("../src/individual-turns");
  const saved=getCampaignPlay(copy.state.campaign.id);
  const copied=saved.session.decision!;
  assert.equal(copied.rotation?.travelDestination,to.name);
  assert.deepEqual(copied.rotation?.choices,[{playerId:copy.state.players.find(p=>p.name==="Cal")!.id,leaderId:copied.partyPlayerIds[0]}]);
  const actor=getCharacters(copy.state.campaign.id).find(h=>h.playerId===copied.partyPlayerIds[0])!;
  const preview=previewTurn("test",saved,actor,copied);
  preview.input={kind:"suggestion",index:1};
  assert.equal(preparedAnswer(preview,saved,actor),undefined,"travel is already pending");
  delete copied.rotation;
  copied.answers=[];
  copied.suggestions.reverse();
  assert.deepEqual(preparedAnswer(preview,saved,actor),{kind:"suggestion",index:0});
  copied.suggestions[0]="Look outside";
  assert.equal(preparedAnswer(preview,saved,actor),undefined,"a new option at the same index cannot replace a queued choice");
  copied.suggestions[0]="Listen";
  copied.suggestionChecks=[{skill:"perception",dc:12,reason:"Distinguish the bells"},null];
  assert.equal(preparedAnswer(preview,saved,actor),undefined,"a new check requires confirmation");
  const checked=previewTurn("checked",saved,actor,copied,[travel]);
  assert.deepEqual(checked.options.map(o=>o.check?.skill),["perception"]);
  checked.input={kind:"suggestion",index:0};
  copied.suggestionChecks[0]!.dc++;
  assert.equal(preparedAnswer(checked,saved,actor),undefined,"a changed check invalidates the preview");
  delete copied.suggestionChecks;
  preview.location="A different room";
  assert.equal(preparedAnswer(preview,saved,actor),undefined);
  await follow(turn.id,b,null);
  assert.deepEqual((await prompt()).rotation?.waitingFollowerIds,[d]);
  await api("POST",`/api/table/decisions/${turn.id}/pass`,host.token,{playerId:d});
  await follow(turn.id,d,a,409);
  const atmosphere=saved.plan!.areas.find(area=>area.id===to.id)!.atmosphere!;
  assert.ok(atmosphere && (await read()).messages.some(m=>m.content.includes(atmosphere.split(/(?<=[.!?])\s+/)[0])));
  assert.deepEqual((await prompt()).playerIds,[b]);
  assert.equal((await read(tokens.get(a))).play.progress.currentAreaId,to.id);
  assert.equal((await read(tokens.get(b))).play.progress.currentAreaId,from.id);
  assert.deepEqual((await read(tokens.get(c))).play.session.partyScenes?.[0].playerIds,[a,c]);
  await answer(b,{kind:"pass"});
  assert.deepEqual((await prompt()).playerIds,[c]);
  assert.equal((await prompt()).scene,to.name);
  const backup=await api<object>("GET","/api/table/export",host.token);
  const restored=await api<SessionResponse>("POST","/api/campaigns/import",undefined,backup);
  assert.equal(restored.state.play.session.decisionLeaderLimit,"individual");
  assert.deepEqual(restored.state.play.session.decision?.playerIds,[restored.state.players.find(p=>p.name==="Cal")!.id]);
  await answer(c,{kind:"nothing"});
  assert.deepEqual((await prompt()).playerIds,[d]);
  const index=(await prompt()).suggestions.indexOf(travel);
  assert.ok(index>=0);
  await api("PATCH","/api/table/disruptive-actions",host.token,{disruptiveActions:"redirect"});
  await answer(d,{kind:"custom",content:`I walk to ${to.name}.`});
  const reunion=await prompt();
  assert.deepEqual(reunion.rotation?.waitingFollowerIds,[b]);
  assert.equal((await read(tokens.get(a))).play.session.decision?.rotation,undefined);
  await follow(reunion.id,a,d,403);
  await follow(reunion.id,b,d);
  const joined=await read();
  assert.equal(joined.play.session.partyScenes,undefined);
  assert.equal(joined.play.progress.currentAreaId,to.id);
  assert.equal(joined.play.progress.elapsedMinutes,1);
  assert.deepEqual(joined.play.session.decision?.playerIds,[a]);
  assert.ok(!joined.messages.some(m=>m.content.includes("Back at ")));

  await api("PATCH","/api/table/narration-settings",host.token,{dmOnlyNarration:true});
  const response=await fetch(`${origin}/api/table/events?token=${host.token}&narrator=1`,{signal:AbortSignal.any([stream.signal,AbortSignal.timeout(10000)])});
  assert.equal(response.status,200);
  const reader=response.body!.pipeThrough(new TextDecoderStream()).pipeThrough(new EventSourceParserStream()).getReader();
  async function speech(){
    for(;;){
      const {value}=await reader.read();
      assert.ok(value);
      const event=JSON.parse(value.data);
      if(event.type==="turn" && event.turn.narrationMessageId) return event.turn.narrationMessageId;
    }
  }
  await answer(a,{kind:"custom",content:"I wave."});
  const during=await read(tokens.get(b));
  assert.equal(during.turn.mode,"resolving");
  const prep=during.play.session.preparation!;
  assert.ok(prep);
  const url=`/api/table/decisions/${prep.id}/prepare`;
  const queue={input:{kind:"custom",content:"I nod."}};
  await api("PUT",url,tokens.get(c),queue,403);
  await api("PUT",url,tokens.get(b),queue);
  assert.equal((await read()).play.session.preparation,undefined);
  assert.equal((await read(tokens.get(b))).play.session.preparation?.queued,"I nod.");
  await api("PUT",url,tokens.get(b),{input:null});
  await api("PUT",url,tokens.get(b),{input:{kind:"custom",content:"I smile."}});
  const passage=await speech();
  await api("POST","/api/table/narration/finished",host.token,{messageId:passage});
  await new Promise(resolve=>setImmediate(resolve));
  const after=await read();
  assert.equal(after.messages.filter(m=>m.role==="user" && m.content==="I smile.").length,1);
  assert.ok(!after.messages.some(m=>m.content.includes("I nod.")));
  await api("PUT",url,tokens.get(b),queue,409);
  await api("POST","/api/table/narration/finished",host.token,{messageId:await speech()});
  await new Promise(resolve=>setImmediate(resolve));
  assert.deepEqual((await prompt()).playerIds,[c]);
  stream.abort();

  await t.test("a confrontation waits for local heroes to join or run away",async()=>{
    const {saveCampaignPlay}=await import("../src/db");
    const {emptyMemory}=await import("../src/story-state");
    const play=getCampaignPlay(host.state.campaign.id);
    const plan=play.plan!;
    const label=plan.mainStory.climax!.requiredBattle!.warning!.confront;
    play.session.manualInitiative=true;
    play.progress!.currentAreaId=plan.encounters[plan.mainStory.climax!.encounterIndex].areaId;
    play.progress!.visitedAreaIds=plan.areas.map(a=>a.id);
    play.narrative??=emptyMemory();
    play.narrative.mechanisms=plan.preparation!.puzzles.map((p,index)=>({index,outcome:"solved",progress:p.mechanics!.proof!.result}));
    saveCampaignPlay(host.state.campaign.id,play);
    await api("POST","/api/table/decisions",host.token,{playerId:null,question:"Stand together?",suggestions:[label,"Step back"]});
    const d=await prompt();
    const leader=d.playerIds[0];
    await answer(leader,{kind:"suggestion",index:0});
    const pending=(await prompt()).rotation!;
    assert.equal(pending.battle,true);
    const [join,run,...rest]=pending.waitingFollowerIds;
    assert.ok(join && run);
    assert.equal((await read(tokens.get(join))).play.session.decision?.rotation?.battle,true);
    await follow(d.id,leader,leader,403);
    await follow(d.id,join,leader);
    await follow(d.id,join,null,409);
    const archive=await api<object>("GET","/api/table/export",host.token);
    const restored=await api<SessionResponse>("POST","/api/campaigns/import",undefined,archive);
    const invitation=restored.state.play.session.decision!.rotation!;
    assert.equal(invitation.battle,true);
    assert.equal(invitation.groups?.[0].memberIds.length,1);
    for(const id of rest) await follow(d.id,id,leader);
    assert.deepEqual((await prompt()).rotation?.waitingFollowerIds,[run]);
    assert.ok(!(await read()).combat?.active);
    await follow(d.id,run,null);
    let after=await read();
    for(let n=0;n<100 && after.turn.mode==="resolving";n++){
      await new Promise(resolve=>setTimeout(resolve,20));
      after=await read();
    }
    assert.ok(after.messages.some(m=>m.content.includes("joins the fight")));
    assert.ok(after.messages.some(m=>m.content.includes("runs to safety")));
    assert.ok(after.combat?.storyClimax,after.messages.at(-1)?.content);
    assert.deepEqual(new Set(after.combat.combatants.filter(c=>c.kind==="pc").map(c=>c.id)),
      new Set(after.characters.filter(h=>h.playerId!==run).map(h=>h.id)));
  });

  await t.test("individual travel publishes the puzzle introduction with the source choices",async()=>{
    const table=await api<SessionResponse>("POST","/api/campaigns",undefined,{preparedAdventure:CHRISTMAS_ADVENTURES[0].id,
      oneOffHours:2,levelRange:{min:3,max:3},storyLanguage:"children",decisionLeaderLimit:"individual"});
    const hero=await api<SessionResponse>("POST","/api/join",undefined,{name:"Fay",code:table.state.campaign.joinCode});
    await api("POST","/api/table/characters",hero.token,{name:"Fay",ancestry:"Human",className:"fighter"});
    await api("PATCH","/api/table/session",table.token,{status:"active"});
    const {plan,narrative}=getCampaignPlay(table.state.campaign.id);
    const area=plan!.areas[1];
    const {arrivalBrief}=await import("../src/turn-brief");
    const {emptyMemory}=await import("../src/story-state");
    const intro=arrivalBrief(plan!,narrative??emptyMemory(),area.id,[hero.state.me.id],true,new Set(),[]);
    assert.ok(intro?.reminder);
    await api("POST","/api/table/decisions",table.token,{playerId:null,question:"Which way?",suggestions:[`Travel to ${area.name}`]});
    const id=(await read(hero.token)).play.session.decision!.id;
    await api("POST",`/api/table/decisions/${id}/answer`,hero.token,{kind:"suggestion",index:0});
    const arrived=await read(hero.token);
    assert.ok(arrived.messages.some(m=>m.role==="assistant" && m.content.includes(intro.reminder)));
    assert.ok(arrived.play.session.decision?.suggestions.some(label=>label.startsWith("Read the ")));
  });

  await t.test("a previous answer in a shared prompt does not enroll that hero in combat",async()=>{
    const table=await api<SessionResponse>("POST","/api/campaigns",undefined,{setting:"A harbour",tone:"heroic"});
    const seats:SessionResponse[]=[];
    for(const name of ["Wren","Finn","Sol"]){
      const seat=await api<SessionResponse>("POST","/api/join",undefined,{name,code:table.state.campaign.joinCode});
      await api("POST","/api/table/characters",seat.token,{name,ancestry:"Human",className:"fighter"});
      seats.push(seat);
    }
    await api("PATCH","/api/table/session",table.token,{status:"active"});
    await api("POST","/api/table/decisions",table.token,{playerId:null,question:"At the pier?",
      suggestions:["Confront the opposition","Look for cover"]});
    const current=async()=> (await read(table.token)).play.session.decision!;
    const id=(await current()).id;
    const url=`/api/table/decisions/${id}`;
    const [first,second,third]=seats;
    await api("POST",`${url}/answer`,first.token,{kind:"suggestion",index:1});
    await api("POST",`${url}/answer`,second.token,{kind:"suggestion",index:0});
    const pending=await current();
    assert.deepEqual(pending.rotation?.groups?.[0].leaderIds,[second.state.me.id]);
    assert.deepEqual(new Set(pending.rotation?.waitingFollowerIds),new Set([first.state.me.id,third.state.me.id]));
    await api("POST",`${url}/follow`,third.token,{leaderId:first.state.me.id},400);
    await api("POST",`${url}/follow`,first.token,{leaderId:null},202);
    assert.deepEqual((await current()).rotation?.waitingFollowerIds,[third.state.me.id]);
  });
});
