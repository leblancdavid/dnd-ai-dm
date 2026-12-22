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
  preview.location="A different room";
  assert.equal(preparedAnswer(preview,saved,actor),undefined);
  await follow(turn.id,b,null);
  assert.deepEqual((await prompt()).rotation?.waitingFollowerIds,[d]);
  await api("POST",`/api/table/decisions/${turn.id}/pass`,host.token,{playerId:d});
  await follow(turn.id,d,a,409);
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
});
