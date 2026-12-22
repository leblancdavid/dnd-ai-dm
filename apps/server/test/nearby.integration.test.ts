import test from "node:test";
import assert from "node:assert/strict";
import {type SessionResponse,type TableState,type AnswerDecisionInput} from "@dnd/shared";

test("nearby choices preserve the shared prompt, checks and secrets across an archive",async t=>{
  Object.assign(process.env,{DM_MODE:"openai",OPENAI_API_KEY:"offline-test",LOREKEEPER_NO_LISTEN:"1",LOG_LEVEL:"silent",DB_PATH:":memory:",
    SCENE_IMAGE_AUTO_GENERATE:"false",PLAYTHROUGH_LOG_DIR:""});
  const network=t.mock.method(globalThis,"fetch",async()=>new Response("offline",{status:400}));
  t.mock.method(Math,"random",()=>.98);
  const {app}=await import("../src/index");
  const {getCampaignPlay}=await import("../src/db");
  t.after(async()=>{await app.close();});
  async function api<T>(url:string,token?:string,payload?:object,expected?:number){
    const r=await app.inject({url,method:url.endsWith("/session")||url.endsWith("/party-scenes")?"PATCH":payload?"POST":"GET",payload,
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
  await answer(next.id,a,{kind:"explore",action:"open"});
  await answer(next.id,b,{kind:"explore",action:"inspect"});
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
  assert.deepEqual(local.privateTo?.sort(),[a,b].sort());
  assert.ok(!(await view(tokens.get(c))).messages.some(m=>m.id===local.id));
  // Ordinary story inspections introduce a feature without requiring a survey.
  const bakery=await api<SessionResponse>("/api/campaigns",undefined,{preparedAdventure:"ready-missing-christmas-star",
    storyLanguage:"children",levelRange:{min:3,max:3},oneOffHours:1});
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
  const seen=await view(tokens.get(start.waitingPlayerIds[0]));
  const narration=(await view(bakery.token)).messages.flatMap(m=>m.narration??[]).join(" ");
  assert.match(narration,/star biscuit tin/,JSON.stringify([seen.messages.at(-1)?.content,seen.play.session.decision?.question]));
  assert.ok(seen.play.session.decision?.nearby?.options.some(o=>o.action==="open"));
  assert.equal(network.mock.callCount(),0);
});
