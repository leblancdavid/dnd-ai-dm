import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { tmpdir } from "node:os";
import { mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { CHRISTMAS_ADVENTURES, type SessionResponse, type TableState } from "@dnd/shared";

// Exercise the live resolver. Mock narration skips localProposal entirely.
Object.assign(process.env,{
  DM_MODE:"openai",OPENAI_API_KEY:"offline-test",LOREKEEPER_NO_LISTEN:"1",LOG_LEVEL:"silent",
  SCENE_IMAGE_AUTO_GENERATE:"false",DB_PATH:path.join(tmpdir(),`opening-${randomUUID()}.sqlite`),
});

test("four seats can investigate and leave each prepared opening with follow choices only on departure",async t=>{
  const logs=mkdtempSync(path.join(tmpdir(),"play-metrics-"));
  process.env.PLAYTHROUGH_LOG_DIR=logs;
  const network=t.mock.method(globalThis,"fetch",async()=>{throw Error("Unexpected provider call");});
  const {app}=await import("../src/index");
  const {getCampaignPlay,saveCampaignPlay,getCharacters}=await import("../src/db");
  const {trackActions}=await import("../src/story-state");
  const {resumeSceneRecovery,explorationMenu}=await import("../src/story-journey");
  const {fallbackChoices}=await import("../src/story-round");
  t.after(async()=>{
    await app.close();
    const lines=readdirSync(logs).flatMap(file=>readFileSync(path.join(logs,file),"utf8").trim().split("\n"));
    rmSync(logs,{recursive:true,force:true});
    assert.doesNotMatch(lines.join("\n"),/Ada|Clem|boot prints|offline-test|Bearer|Inspect the/);
    const events=lines.map(line=>JSON.parse(line));
    const local=events.find(e=>e.event==="validated" && e.localSplit);
    assert.ok(local && events.some(e=>e.event==="message" && e.id===local.id));
    assert.ok(events.some(e=>e.event==="recovery" && e.withdrawn));
    assert.ok(!events.some(e=>e.event==="request"));
  });
  async function api<T>(method:"GET"|"POST"|"PATCH",url:string,token?:string,payload?:object):Promise<T> {
    const r=await app.inject({method,url,headers:token ? {authorization:`Bearer ${token}`} : {},payload});
    assert.ok(r.statusCode<400,r.body);
    return r.body ? r.json() : undefined as T;
  }
  const pair=CHRISTMAS_ADVENTURES.slice(0,2);
  for (const entry of pair) {
    const host=await api<SessionResponse>("POST","/api/campaigns",undefined,{
      preparedAdventure:entry.id,levelRange:{min:3,max:3},oneOffHours:1,storyLanguage:"children",decisionLeaderLimit:"individual",
    });
    const tokens=new Map<string,string>();
    for(const name of ["Ada","Ben","Cal"]) {
      const player=await api<SessionResponse>("POST","/api/join",undefined,{code:host.state.campaign.joinCode,name});
      await api("POST","/api/table/characters",player.token,{name,ancestry:"Human",className:"fighter"});
      tokens.set(player.state.me.id,player.token);
    }
    const [a,b,c]=[...tokens.keys()];
    await api("PATCH","/api/table/session",host.token,{status:"active"});
    const read=()=>api<TableState>("GET","/api/table",host.token);
    const [from,to]=(await read()).plan!.areas;
    const travel=`Travel to ${to.name}`;
    await api("POST","/api/table/decisions",host.token,{playerId:null,question:"Where next?",suggestions:[travel]});
    for (const [player,where] of [[a,undefined],[b,from.name],[c,from.name],[a,to.name]] as const) {
      const current=(await read()).play.session.decision!;
      assert.deepEqual(current.playerIds,[player]);
      assert.equal(current.scene,where);
      const index=where ? current.suggestions.findIndex(s=>/^(Inspect|Read) /.test(s)) : 0;
      assert.ok(index>=0,`${where}: ${current.suggestions.join(", ")}`);
      await api("POST",`/api/table/decisions/${current.id}/answer`,tokens.get(player),
        player===c ? {kind:"pass"} : {kind:"suggestion",index});
      if (!where) for (const seat of [b,c])
        await api("POST",`/api/table/decisions/${current.id}/follow`,tokens.get(seat),{leaderId:null});
      await new Promise(resolve=>setImmediate(resolve));
      assert.equal(network.mock.callCount(),0,`${entry.title}: ${current.suggestions[index]}`);
    }
    const next=await read();
    assert.equal(next.play.session.decision?.scene,from.name);
    assert.deepEqual(next.play.session.decision?.playerIds,[b]);
    const finding=next.messages.at(-1)!;
    assert.equal(finding.privateTo,undefined);
    const remote=await api<TableState>("GET","/api/table",tokens.get(b));
    assert.ok(remote.messages.some(m=>m.id===finding.id && m.content===finding.content));
    assert.ok(!next.messages.some(m=>m.content.startsWith("Back at ")));
  }
  for (const [iteration,entry] of [...CHRISTMAS_ADVENTURES,...pair,...pair,...pair,...pair,...pair].entries()) {
    const host=await api<SessionResponse>("POST","/api/campaigns",undefined,{
      preparedAdventure:entry.id,levelRange:{min:3,max:3},oneOffHours:1,storyLanguage:"children",
    });
    const tokens=new Map<string,string>();
    for(const name of ["Ada","Ben","Cal","Dee"]) {
      const player=await api<SessionResponse>("POST","/api/join",undefined,{code:host.state.campaign.joinCode,name});
      await api("POST","/api/table/characters",player.token,{name,ancestry:"Human",className:"fighter"});
      tokens.set(player.state.me.id,player.token);
    }
    const style=entry===CHRISTMAS_ADVENTURES[0] ? "rich" : entry===CHRISTMAS_ADVENTURES[1] ? "concise" : "balanced";
    await api("PATCH","/api/table/story-detail",host.token,{storyDetail:style});
    await api("PATCH","/api/table/session",host.token,{status:"active"});
    const read=()=>api<TableState>("GET","/api/table",host.token);
    for (const phase of ["opening","travel","investigate"]) {
      const travel=phase==="travel";
      const decision=(await read()).play.session.decision!;
      if (phase==="opening") {
        assert.equal(host.state.play.session.disruptiveActions,"guided");
        assert.equal(new Set(decision.suggestions).size,4,entry.title);
        assert.equal(decision.suggestionSkills,undefined);
      }
      if (phase==="travel") assert.ok(decision.suggestions.some(s=>s.startsWith("Study the ")),entry.title);
      assert.deepEqual(decision.rotation?.waitingFollowerIds,[]);
      const destination=decision.suggestions.findIndex(s=>s.startsWith("Travel to "));
      if(travel) assert.ok(destination>=0,entry.title);
      // Generated menus can describe the same exit using a route noun.
      // Exercise the saved option through leader grouping and arrival.
      if (travel && iteration < 2) {
        const saved = getCampaignPlay(host.state.campaign.id);
        const copy=structuredClone(saved);
        const seats=[...tokens.keys()];
        const playerId=seats[0];
        const text=iteration===0?"Ask Clem about the brass feather":"Inspect the conductor’s ledger";
        const location=copy.plan!.areas.find(a=>a.id===copy.progress!.currentAreaId)!.name;
        trackActions(copy.narrative!,location,{party:true,actions:[{playerId,text,actionId:"retry"}],results:[]},
          [{action:0,status:"deferred",quote:"The question is still open."}],undefined,false,false,seats);
        const input={playerId,question:"What next?",suggestions:[`Withdraw my action: ${text}`],suggestionChecks:[null]};
        assert.deepEqual(explorationMenu(copy,seats,input).suggestions,[text,...input.suggestions]);
        assert.equal(explorationMenu(copy,seats.slice(0,3),input),input);
        assert.equal(explorationMenu(copy,seats,{...input,playerId:seats[1]}).suggestions.length,1);
        const route = iteration === 0 ? "bakery stairs" : "old stone bridge";
        saved.session.decision!.suggestions[destination] =
          decision.suggestions[destination].replace(/^Travel to /, `Take the ${route} to `);
        saveCampaignPlay(host.state.campaign.id, saved);
      }
      if(travel && iteration>=CHRISTMAS_ADVENTURES.length) {
        const inspect=decision.suggestions.findIndex(s=>s.startsWith("Inspect the "));
        const study=decision.suggestionSkills!.indexOf("perception");
        if(iteration>=CHRISTMAS_ADVENTURES.length+4*pair.length){
          const [a,b,c]=decision.playerIds;
          for(const id of [a,b,c])
            await api("POST",`/api/table/decisions/${decision.id}/answer`,tokens.get(id),{kind:"suggestion",index:id===b?destination:study});
          const follower=(await read()).play.session.decision!.rotation!.waitingFollowerIds[0];
          await api("POST",`/api/table/decisions/${decision.id}/follow`,tokens.get(follower),{leaderId:b});
          await new Promise(resolve=>setImmediate(resolve));
          const request=await read();
          assert.deepEqual(request.play.session.decision?.waitingPlayerIds,[a,c]);
          assert.equal(request.play.session.partyScenes,undefined);
          const rng=t.mock.method(Math,"random",()=>0);
          const mixed=iteration%2===0;
          for(const id of [c,a]) {
            if(mixed && id===a) rng.mock.mockImplementation(()=>.99);
            await api("POST",`/api/table/decisions/${request.play.session.decision!.id}/answer`,tokens.get(id),{kind:"roll"});
          }
          rng.mock.restore();
          await new Promise(resolve=>setImmediate(resolve));
          const moved=await read();
          assert.equal(network.mock.callCount(),0);
          assert.deepEqual(moved.play.session.partyScenes?.map(s=>new Set(s.playerIds)),[new Set([a,c]),new Set([b,follower])]);
          const task=moved.plan!.mainStory.milestones[0].skillChallenges![0];
          assert.equal(moved.messages.at(-1)!.content.split(mixed?task.success:task.setback).length,2);
          break;
        }
        if (iteration >= CHRISTMAS_ADVENTURES.length + 3*pair.length) {
          const ids=decision.playerIds;
          for (const id of ids)
            await api("POST",`/api/table/decisions/${decision.id}/answer`,tokens.get(id),{kind:"suggestion",index:study});
          await new Promise(resolve=>setImmediate(resolve));
          const checkState=await read();
          const check=checkState.play.session.decision!;
          assert.deepEqual(check.waitingPlayerIds,ids);
          assert.equal(checkState.messages.at(-1)?.content.match(/roll for Perception/g)?.length,1);
          const url=`/api/table/decisions/${check.id}/answer`;
          const roll=(id:string)=>api("POST",url,tokens.get(id),{kind:"roll"});
          const follower=[...tokens.keys()].find(id=>!ids.includes(id))!;
          for(const id of [...ids,follower]) {
            const view=await api<TableState>("GET","/api/table",tokens.get(id));
            assert.equal(view.play.session.decision?.skillCheck?.skill,id===follower?undefined:"perception");
          }
          const mixed=iteration%2===0;
          const rng=t.mock.method(Math,"random",()=>mixed?0:.99);
          const first=ids[iteration%2===0?0:2];
          await roll(first);
          rng.mock.mockImplementation(()=>.99);
          const partial=await read();
          assert.deepEqual(partial.play.session.decision?.waitingPlayerIds,ids.filter(id=>id!==first));
          assert.equal(partial.messages.length,checkState.messages.length+1);
          for(const id of [first,follower]) {
            const response=await app.inject({method:"POST",url,headers:{authorization:`Bearer ${tokens.get(id)}`},payload:{kind:"roll"}});
            assert.equal(response.statusCode,403);
          }
          const saved=await api<object>("GET","/api/table/export",host.token);
          const copy=await api<SessionResponse>("POST","/api/campaigns/import",undefined,saved);
          assert.equal(copy.state.play.session.decision?.waitingPlayerIds.length,2);
          assert.equal(getCampaignPlay(copy.state.campaign.id).session.decision?.skillCheck?.round.results.length,1);
          await Promise.all(ids.filter(id=>id!==first).map(roll));
          rng.mock.restore();
          await new Promise(resolve=>setImmediate(resolve));
          const done=await read();
          const task=done.plan!.mainStory.milestones[0].skillChallenges![0];
          assert.equal(done.messages.slice(checkState.messages.length).filter(m=>m.playerRollBy).length,3);
          assert.equal(done.messages.at(-1)?.content.split(task.success).length,2,done.messages.at(-1)?.content);
          assert.equal(getCampaignPlay(host.state.campaign.id).narrative!.actions!
            .filter(a=>a.playerId===first && a.status==="failure").length,mixed?1:0);
          const fact=getCampaignPlay(host.state.campaign.id).characterKnowledge?.find(f=>f.fact.includes(task.success));
          assert.deepEqual(new Set(fact?.characterIds),new Set(done.characters.map(h=>h.id)));
          assert.equal(network.mock.callCount(),0);
          break;
        }
        const rolling=iteration>=CHRISTMAS_ADVENTURES.length+pair.length;
        assert.ok(inspect>=0);
        for (const [i,id] of decision.playerIds.entries())
          await api("POST",`/api/table/decisions/${decision.id}/answer`,tokens.get(id),{kind:"suggestion",index:i===1?destination:rolling && i===2?study:inspect});
        const follower=(await read()).play.session.decision!.rotation!.waitingFollowerIds[0];
        await api("POST",`/api/table/decisions/${decision.id}/follow`,tokens.get(follower),{leaderId:decision.playerIds[1]});
        await new Promise(resolve=>setImmediate(resolve));
        if (rolling) {
          const check=(await read()).play.session.decision!;
          assert.equal(network.mock.callCount(),0,"request the prepared check locally");
          assert.equal(check.skillCheck?.skill,"perception");
          const start=performance.now();
          const rng=t.mock.method(Math,"random",()=>iteration>=CHRISTMAS_ADVENTURES.length+2*pair.length ? .99 : .01);
          await api("POST",`/api/table/decisions/${check.id}/answer`,tokens.get(decision.playerIds[2]),{kind:"roll"});
          rng.mock.restore();
          await new Promise(resolve=>setImmediate(resolve));
          t.diagnostic(`${entry.title}: ${(performance.now()-start).toFixed(0)}ms from roll to split`);
        }
        const split=await read();
        assert.equal(network.mock.callCount(),0,entry.title);
        assert.deepEqual(split.play.session.partyScenes?.map(s=>s.playerIds.length),[2,2]);
        assert.ok(split.play.session.partyScenes?.[1].playerIds.includes(follower));
        const finding=split.plan!.areas[0].observations![3].finding;
        assert.equal(split.messages.at(-1)!.content.split(finding).length,2);
        assert.equal(split.play.session.decision?.scene,split.plan!.areas[0].name);
        const options=split.play.session.decision!.suggestions;
        const area=split.plan!.areas[0];
        assert.deepEqual(options,[
          area.observations![4].commands![0],area.observations![5].commands![0],
          ...area.observations!.filter(o=>o.factId==="ladder").map(o=>o.commands![0]),
          ...rolling?[]:[split.plan!.mainStory.milestones[0].skillChallenges![0].commands![0]],decision.suggestions[destination],
        ]);
        for(const id of split.play.session.decision!.playerIds)
        {
          const menu=(await api<TableState>("GET","/api/table",tokens.get(id))).play.session.decision!;
          assert.deepEqual(menu.suggestions,options);
          assert.deepEqual(menu.suggestionSkills,rolling?undefined:options.map((_,i)=>i===options.length-2?"perception":null));
          assert.ok(!("suggestionChecks" in menu));
        }
        assert.equal((await api<TableState>("GET","/api/table",tokens.get(follower))).play.session.decision?.suggestionSkills,undefined);
        assert.equal((await api<TableState>("GET","/api/table",tokens.get(follower))).play.session.decision?.question,null);
        let catchUp=split.play.session.decision!;
        if (!rolling) {
          const play=getCampaignPlay(host.state.campaign.id);
          const party=getCharacters(host.state.campaign.id);
          const actions=catchUp.playerIds.map((playerId,i)=>({playerId,actionId:randomUUID(),text:`Inspect the window ${i}`}));
          trackActions(play.narrative!,area.name,{actions,results:[],party:true},
            actions.map((a,action)=>({action,status:"deferred",quote:a.text})),undefined,false,false,catchUp.playerIds);
          assert.equal(resumeSceneRecovery(play,party),undefined);
          const d=play.session.decision!;
          d.suggestions=fallbackChoices;
          d.suggestionChecks=[null,null];
          d.answers.push({playerId:catchUp.playerIds[0],input:{kind:"pass"}});
          assert.equal(resumeSceneRecovery(play,party),undefined);
          d.answers=[];
          const recovery=resumeSceneRecovery(play,party)!;
          assert.ok(recovery.playerId);
          play.session.decision={...play.session.decision!,...recovery,partyPlayerIds:[],answers:[]};
          saveCampaignPlay(host.state.campaign.id,play);
          for (const count of [1,0]) {
            const prompt=(await read()).play.session.decision!;
            assert.match(prompt.suggestions[1],/^Withdraw my action:/);
            const url=`/api/table/decisions/${prompt.id}/answer`;
            const other=catchUp.playerIds.find(id=>id!==prompt.playerId)!;
            const denied=await app.inject({method:"POST",url,headers:{authorization:`Bearer ${tokens.get(other)}`},payload:{kind:"suggestion",index:1}});
            assert.equal(denied.statusCode,403);
            await api("POST",url,tokens.get(prompt.playerId!),{kind:"suggestion",index:1});
            const records=getCampaignPlay(host.state.campaign.id).narrative!.actions!;
            assert.equal(records.filter(a=>a.status==="deferred").length,count);
            assert.equal(records.filter(a=>a.status==="abandoned").length,2-count);
          }
          catchUp=(await read()).play.session.decision!;
          // The two investigators stay behind while the others are away.
          const task=split.plan!.mainStory.milestones[0].skillChallenges![0];
          const studyIndex=catchUp.suggestions.indexOf(task.commands![0]);
          assert.ok(studyIndex>=0);
          for(const id of catchUp.playerIds)
            await api("POST",`/api/table/decisions/${catchUp.id}/answer`,tokens.get(id),{kind:"suggestion",index:studyIndex});
          await new Promise(resolve=>setImmediate(resolve));
          const request=await read();
          const check=request.play.session.decision!;
          assert.equal(network.mock.callCount(),0,"invite matching investigators together");
          assert.deepEqual(check.waitingPlayerIds,catchUp.playerIds);
          const names=catchUp.playerIds.map(id=>split.characters.find(h=>h.playerId===id)!.name);
          assert.ok(request.messages.at(-1)?.content.includes(`${names.join(" and ")}, roll for Perception`));
          const rng=t.mock.method(Math,"random",()=>0);
          for(const [i,id] of [...catchUp.playerIds].reverse().entries()){
            if(i && iteration%2===0) rng.mock.mockImplementation(()=>.99);
            await api("POST",`/api/table/decisions/${check.id}/answer`,tokens.get(id),{kind:"roll"});
          }
          rng.mock.restore();
          await new Promise(resolve=>setImmediate(resolve));
          const after=await read();
          const messages=after.messages.slice(request.messages.length);
          assert.equal(network.mock.callCount(),0,"resolve the scene's own shared rolls locally");
          assert.equal(messages.filter(m=>m.playerRollBy).length,2);
          const result=messages.at(-1)!.content;
          assert.equal(result.split("\n\n").length,1,result);
          assert.equal(result.split(iteration%2===0?task.success:task.setback).length,2,result);
          assert.ok(names.every(name=>result.includes(name)),result);
          assert.ok(!result.includes(iteration%2===0?task.setback:task.success),result);
          const remote=await api<TableState>("GET","/api/table",tokens.get(follower));
          assert.ok(remote.messages.some(m=>m.id===messages.at(-1)!.id && m.content===result));
          assert.ok(!remote.messages.some(m=>messages.some(local=>local.playerRollBy && local.id===m.id)));
          catchUp=after.play.session.decision!;
        }
        if (rolling) {
          const rotate=iteration===CHRISTMAS_ADVENTURES.length+pair.length;
          if (rotate) await api("PATCH","/api/table/split-scene-turns",host.token,{splitSceneTurns:1});
          for(const [index,id] of catchUp.playerIds.entries())
            await api("POST",`/api/table/decisions/${catchUp.id}/answer`,tokens.get(id),{kind:"suggestion",index});
          await new Promise(resolve=>setImmediate(resolve));
          assert.equal(network.mock.callCount(),0,"resolve the witnessed inspection and conversation together");
          const saved=getCampaignPlay(host.state.campaign.id);
          assert.ok(saved.narrative!.actions!.slice(0,2).every(a=>a.status==="resolved"));
          for (const o of area.observations!.slice(4,6)) {
            const fact=saved.narrative!.ledger!.find(e=>e.quote===o.finding);
            assert.deepEqual(new Set(fact?.witnesses),new Set(tokens.keys()));
            const learned=saved.characterKnowledge?.find(k=>k.fact.includes(o.finding));
            assert.deepEqual(new Set(learned?.characterIds),new Set(split.characters.filter(h=>h.playerId).map(h=>h.id)),o.finding);
          }
          catchUp=(await read()).play.session.decision!;
          if (rotate) {
            const rotated=await read();
            const incoming=split.play.session.partyScenes![1];
            assert.equal(catchUp.scene,incoming.location);
            assert.deepEqual(new Set(catchUp.playerIds),new Set(incoming.playerIds));
            const cut=rotated.messages.at(-1)!;
            assert.deepEqual(cut.privateTo,incoming.playerIds);
            assert.ok(cut.content.startsWith(`Back at ${incoming.location}: `));
            assert.equal(cut.content.split("\n").length,1);
            assert.equal(network.mock.callCount(),0);
            break;
          }
          assert.equal(catchUp.suggestions.at(-1),options.at(-1));
        }
        if (!rolling) {
          const play=getCampaignPlay(host.state.campaign.id);
          const waiting=play.session.partyScenes![1];
          const actions=waiting.playerIds.map(playerId=>({playerId,actionId:randomUUID(),text:"Inspect the railing"}));
          trackActions(play.narrative!,waiting.location,{actions,results:[],party:true},
            actions.map((a,action)=>({action,status:"deferred",quote:a.text})),undefined,false,false,waiting.playerIds);
          const d=play.session.decision!;
          d.suggestions=[`Take the stairs to ${waiting.location}`,`Climb the iron ladder to ${waiting.location}`];
          d.suggestionChecks=[null,null];
          saveCampaignPlay(host.state.campaign.id,play);
        }
        for(const [i,id] of catchUp.playerIds.entries())
          await api("POST",`/api/table/decisions/${catchUp.id}/answer`,tokens.get(id),{kind:"suggestion",index:rolling?catchUp.suggestions.length-1:i});
        const reunited=await read();
        const destinationArea=split.plan!.areas[1];
        assert.equal(reunited.play.session.partyScenes,undefined);
        assert.equal(reunited.play.progress.currentAreaId,destinationArea.id);
        const saved=getCampaignPlay(host.state.campaign.id);
        assert.deepEqual(saved.progress?.travelledPaths,[{from:area.id,to:destinationArea.id}]);
        assert.equal(saved.progress?.elapsedMinutes,1);
        assert.equal(reunited.play.session.decision?.suggestions.length,4);
        assert.match(reunited.messages.at(-1)!.content,/ join /);
        assert.equal(network.mock.callCount(),0);
        continue;
      }
      for(const [index,id] of decision.playerIds.entries())
        await api("POST",`/api/table/decisions/${decision.id}/answer`,tokens.get(id),{kind:"suggestion",index:travel?destination:index%decision.suggestions.length});
      if (travel) {
        const invitation=(await read()).play.session.decision!;
        assert.deepEqual(invitation.rotation?.waitingFollowerIds,decision.rotation?.followerIds);
        for (const id of invitation.rotation!.waitingFollowerIds)
          await api("POST",`/api/table/decisions/${decision.id}/follow`,tokens.get(id),{leaderId:decision.playerIds[0]});
      }
      await new Promise(resolve=>setImmediate(resolve));
      const state=await read();
      assert.equal(network.mock.callCount(),0,`${iteration} ${entry.title} ${phase}: ${decision.suggestions.join(", ")}`);
      assert.notEqual(state.turn.mode,"resolving",entry.title);
      assert.ok(state.play.session.decision?.suggestions.length,entry.title);
      const spoken=state.messages.filter(m=>m.role==="assistant").at(-1)!.narration!.join(" ");
      if(phase==="opening"){
        const [witness,,object]=state.plan!.areas[0].observations!;
        assert.ok(spoken.includes(witness.finding),entry.title);
        assert.equal(spoken.includes(witness.reaction!),style!=="concise",entry.title);
        assert.equal(spoken.includes(object.reaction!),style==="rich",entry.title);
      }
      assert.equal(state.play.progress.currentAreaId==="start",phase==="opening");
      if(travel) assert.equal(state.play.session.decision?.suggestions.length,4,entry.title);
      if(phase==="investigate") {
        assert.ok(state.play.session.decision?.suggestions.some(s=>s.startsWith("Travel to ")),entry.title);
        const saved=getCampaignPlay(host.state.campaign.id);
        const here=state.plan!.areas[1];
        const records=saved.narrative!.actions!;
        const pending=records.filter(a=>a.intent==="Inspect the railing");
        assert.equal(pending.length,iteration>=CHRISTMAS_ADVENTURES.length && iteration<CHRISTMAS_ADVENTURES.length+pair.length ? 2 : 0);
        assert.ok(pending.every(a=>a.status==="deferred" && a.witnesses?.length===2));
        const investigated=records.filter(a=>a.intent!=="Inspect the railing").slice(0,3);
        assert.equal(investigated.length,3);
        assert.ok(investigated.every(a=>a.location===here.name && a.status==="resolved"),JSON.stringify(investigated));
        assert.ok(spoken.includes(here.observations![2].finding));
      }
    }
  }
});
