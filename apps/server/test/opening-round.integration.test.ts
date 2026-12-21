import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { CHRISTMAS_ADVENTURES, type SessionResponse, type TableState } from "@dnd/shared";

// Exercise the live resolver. Mock narration skips localProposal entirely.
Object.assign(process.env,{
  DM_MODE:"openai",OPENAI_API_KEY:"offline-test",LOREKEEPER_NO_LISTEN:"1",LOG_LEVEL:"silent",
  SCENE_IMAGE_AUTO_GENERATE:"false",DB_PATH:path.join(tmpdir(),`opening-${randomUUID()}.sqlite`),
});

test("four seats can investigate and leave each prepared opening without a provider or a follow prompt",async t=>{
  const network=t.mock.method(globalThis,"fetch",async()=>{throw Error("Unexpected provider call");});
  const {app}=await import("../src/index");
  const {getCampaignPlay}=await import("../src/db");
  t.after(()=>app.close());
  async function api<T>(method:"GET"|"POST"|"PATCH",url:string,token?:string,payload?:object):Promise<T> {
    const r=await app.inject({method,url,headers:token ? {authorization:`Bearer ${token}`} : {},payload});
    assert.ok(r.statusCode<400,r.body);
    return r.body ? r.json() : undefined as T;
  }
  for (const [iteration,entry] of [...CHRISTMAS_ADVENTURES,...CHRISTMAS_ADVENTURES.slice(0,2)].entries()) {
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
      if(travel && iteration>=CHRISTMAS_ADVENTURES.length) {
        const inspect=decision.suggestions.findIndex(s=>s.startsWith("Inspect the "));
        assert.ok(inspect>=0);
        for (const [i,id] of decision.playerIds.entries())
          await api("POST",`/api/table/decisions/${decision.id}/answer`,tokens.get(id),{kind:"suggestion",index:i===1?destination:inspect});
        const follower=(await read()).play.session.decision!.rotation!.waitingFollowerIds[0];
        await api("POST",`/api/table/decisions/${decision.id}/follow`,tokens.get(follower),{leaderId:decision.playerIds[1]});
        await new Promise(resolve=>setImmediate(resolve));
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
          split.plan!.mainStory.milestones[0].skillChallenges![0].commands![0],decision.suggestions[destination],
        ]);
        for(const id of split.play.session.decision!.playerIds)
        {
          const menu=(await api<TableState>("GET","/api/table",tokens.get(id))).play.session.decision!;
          assert.deepEqual(menu.suggestions,options);
          assert.deepEqual(menu.suggestionSkills,[null,null,"perception",null]);
          assert.ok(!("suggestionChecks" in menu));
        }
        assert.equal((await api<TableState>("GET","/api/table",tokens.get(follower))).play.session.decision?.suggestionSkills,undefined);
        assert.equal((await api<TableState>("GET","/api/table",tokens.get(follower))).play.session.decision?.question,null);
        const catchUp=split.play.session.decision!;
        for(const id of catchUp.playerIds)
          await api("POST",`/api/table/decisions/${catchUp.id}/answer`,tokens.get(id),{kind:"suggestion",index:options.length-1});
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
      await new Promise(resolve=>setImmediate(resolve));
      const state=await read();
      assert.equal(network.mock.callCount(),0,entry.title);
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
        assert.ok(saved.narrative?.actions?.slice(0,3).every(a=>a.location===here.name && a.status==="resolved"));
        assert.ok(spoken.includes(here.observations![2].finding));
      }
    }
  }
});
