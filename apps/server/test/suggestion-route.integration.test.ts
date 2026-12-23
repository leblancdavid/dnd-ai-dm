import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {appendFileSync} from "node:fs";
import test from "node:test";
import {narrativeScore} from "./narrative-score";
import {CHRISTMAS_ADVENTURES,PREPARED_ADVENTURES,type SessionResponse,type TableState} from "@dnd/shared";

test("prepared tables follow only published suggestions",async t=>{
  Object.assign(process.env,{DM_MODE:"openai",OPENAI_API_KEY:"offline-test",LOREKEEPER_NO_LISTEN:"1",
    LOG_LEVEL:"silent",SCENE_IMAGE_AUTO_GENERATE:"false",DB_PATH:":memory:",PLAYTHROUGH_LOG_DIR:""});
  const network=t.mock.method(globalThis,"fetch",async()=>new Response("Offline",{status:400}));
  let die=.99;
  t.mock.method(Math,"random",()=>die);
  const {app}=await import("../src/index");
  const {getCampaignPlay}=await import("../src/db");
  const {graphSnapshot,replayGraph,localActions}=await import("../src/story-graph");
  const checks={snapshots:0,passages:0,adjacentRepeats:0,choices:0,blocked:0,spent:0,facts:0,uncited:0,earlyReveals:0};
  const seenMessages=new Set<string>();
  const seenFacts=new Set<string>();
  const score=narrativeScore();
  let run:ReturnType<typeof score.campaign>;
  function audit(state:TableState) {
    const before=checks.blocked+checks.earlyReveals+checks.uncited;
    run.prompt(state.play.session.decision);
    const play=getCampaignPlay(state.campaign.id);
    assert.ok(play.storyEvents?.length);
    assert.deepEqual(replayGraph(play.storyEvents),graphSnapshot(play));
    assert.ok(!("storyEvents" in state.play));
    checks.snapshots++;
    const area=play.plan!.areas.find(a=>a.id===state.play.progress.currentAreaId)!;
    const seats=state.characters.flatMap(h=>h.playerId?[h.playerId]:[]);
    const graph=localActions(play.plan!,area,play.narrative,seats);
    for(const label of state.play.session.decision?.suggestions??[]) {
      checks.choices++;
      const status=graph.state(label);
      if(status==="blocked") checks.blocked++;
      if(status==="spent") checks.spent++;
    }
    const spoken=state.messages.filter(m=>m.role==="assistant" && !m.privateTo && m.narration?.length);
    for(const [i,m] of spoken.entries()) {
      if(seenMessages.has(m.id)) continue;
      seenMessages.add(m.id);
      checks.passages++;
      run.passage(m.narration!.join(" "),play.plan!,area);
      if(i && m.content===spoken[i-1].content) checks.adjacentRepeats++;
      const room=play.plan!.nearby?.find(s=>s.areaId===area.id);
      const site=play.progress?.nearby?.find(s=>s.areaId===area.id);
      if(room?.cache && m.content.includes(room.cache.inside) &&
         !["opened","disarmed","triggered","bypassed"].includes(site?.status??"")) checks.earlyReveals++;
    }
    for(const fact of graph.receipts) {
      const id=JSON.stringify([state.campaign.id,area.id,fact.factId]);
      if(!fact.factId || seenFacts.has(id)) continue;
      seenFacts.add(id);
      checks.facts++;
      const cited=spoken.some(m=>m.content.includes(fact.quote));
      score.count("citedDiscovery",cited);
      if(!cited) checks.uncited++;
    }
    score.count("consistentCheckpoint",before===checks.blocked+checks.earlyReveals+checks.uncited);
  }
  const {routeCombat}=await import("../src/route-combat");
  const {preparedEnding,trackActions,victoryDecision,objectiveError}=await import("../src/story-state");
  const {objectivePassage}=await import("../src/story-intent");
  const {achieved}=await import("../src/story-director");
  const report=process.env.GUIDED_REPORT;
  function record(host:SessionResponse,players:number,mode:string,decisions:number,result:string,
      battle?:ReturnType<typeof routeCombat>,seed?:number){
    if(!report) return;
    const plan=getCampaignPlay(host.state.campaign.id).plan!;
    const planHash=createHash("sha256").update(JSON.stringify(plan)).digest("hex");
    appendFileSync(report,JSON.stringify({id:plan.prepared!.id,hours:plan.oneOffHours,planHash,
      alternate:!!plan.prepared!.alternatePuzzles,players,level:plan.levelRange!.min,mode,decisions,result,
      seed,battle:battle?.outcome,rounds:battle?.finale?.rounds,rescue:battle?.finale?.objective?.result,
      knockdowns:battle?.finale?.knockdowns,deaths:battle?.finale?.deaths,allActed:battle?.finale?.allActed})+"\n");
  }
  t.after(async()=>{await app.close();});
  async function api<T>(url:string,token?:string,payload?:object):Promise<T>{
    const r=await app.inject({url,method:payload?"POST":"GET",payload,headers:token?{authorization:`Bearer ${token}`} : {}});
    assert.ok(r.statusCode<400,r.body.slice(0,250));
    return r.body?r.json():undefined as T;
  }
  async function table(entry:typeof PREPARED_ADVENTURES[number],hours:number,size:number,alternate=false){
    run=score.campaign();
    const host=await api<SessionResponse>("/api/campaigns",undefined,{preparedAdventure:entry.id,
      partyRange:{min:entry.minPlayers,max:entry.maxPlayers},levelRange:{min:3,max:3},
      storyLanguage:entry.language,oneOffHours:hours,alternatePuzzles:alternate||undefined});
    const tokens=new Map<string,string>();
    for(const name of ["Ada","Ben","Cal","Dee","Eve","Finn","Gil","Hal"].slice(0,size)){
      const p=await api<SessionResponse>("/api/join",undefined,{code:host.state.campaign.joinCode,name});
      await api("/api/table/characters",p.token,{name,ancestry:"Human",className:"fighter"});
      tokens.set(p.state.me.id,p.token);
    }
    const headers={authorization:`Bearer ${host.token}`};
    assert.equal((await app.inject({method:"PATCH",url:"/api/table/session",headers,payload:{status:"active"}})).statusCode,200);
    return {host,tokens};
  }
  const stops=new Map<string,number>();
  let completed=0,turns=0,endings=0,refusals=0,classics=0;
  const count=(key:string)=>stops.set(key,(stops.get(key)??0)+1);
  const full=process.env.GUIDED_MATRIX==="all";
  const nearby=process.env.GUIDED_NEARBY==="1";
  let sites=0;
  const stories=full?CHRISTMAS_ADVENTURES:CHRISTMAS_ADVENTURES.slice(0,1);
  // Standalone adventures have different opening menus. Try the public
  // conversation, reading and direct travel at both ends of their seat range.
  for(const entry of PREPARED_ADVENTURES.filter(e=>!("storyId" in e)))
  for(const size of [entry.minPlayers,entry.maxPlayers]) for(const start of [0,2,3]){
    const {host,tokens}=await table(entry,1,size);
    const path:string[]=[];
    for(let turn=0;turn<=12;turn++){
      await new Promise(resolve=>setImmediate(resolve));
      const state=await api<TableState>("/api/table",host.token);
      audit(state);
      const d=state.play.session.decision;
      const context=`${entry.id} ${size}: ${path.join(" / ")}`;
      assert.equal(network.mock.callCount(),0,context);
      assert.ok(d?.waitingPlayerIds.length && turn<12,context);
      if(d.suggestions.includes(state.plan!.mainStory.climax!.requiredBattle!.warning!.confront)){
        assert.equal(getCampaignPlay(host.state.campaign.id).narrative?.mechanisms?.[0].outcome,"solved");
        record(host,size,`opening-${start}`,turn,"battle ready");
        classics++;
        break;
      }
      const steps=state.plan!.preparation!.puzzles[0].mechanics!.steps!;
      const pick=turn===0?d.suggestions[start]:d.suggestions.find(s=>s.startsWith("Travel to ")) ??
        d.suggestions.find(s=>steps.includes(s)) ?? d.suggestions.find(s=>s.startsWith("Read ")) ?? d.suggestions[0];
      path.push(pick);
      for(const [i,id] of d.waitingPlayerIds.entries()){
        const own=(await api<TableState>("/api/table",tokens.get(id))).play.session.decision!;
        const index=own.suggestions.indexOf(pick);
        assert.ok(index>=0,context);
        await api(`/api/table/decisions/${d.id}/answer`,tokens.get(id),
          i && steps.includes(pick)?{kind:"pass"}:{kind:"suggestion",index});
        if(d.firstChoice) break;
      }
      if(pick.startsWith("Travel to ")) for(const id of d.rotation?.followerIds??[])
        await api(`/api/table/decisions/${d.id}/follow`,tokens.get(id),{leaderId:d.waitingPlayerIds[0]});
    }
  }
  const modes=["related","same","split","mixed","mistake","compare","refusal"];
  for(const entry of stories) for(const hours of entry.supportedHours)
  for(const mode of modes) {
    if(mode==="refusal" && hours<3) continue;
    const {host,tokens}=await table(entry,hours,mode==="same"?2:mode==="mixed"?8:4,mode==="same"||mode==="mixed");
    const calls=network.mock.callCount();
    const path:string[]=[];
    const attempted=new Set<string>();
    const searched=new Set<string>();
    // A party can take each optional conversation one question at a time.
    const turnLimit=32+(getCampaignPlay(host.state.campaign.id).plan!.areas.at(-1)?.observations?.filter(o=>o.kind==="ask" && o.requires).length??0);
    for(let turn=0;turn<turnLimit;turn++){
      await new Promise(resolve=>setImmediate(resolve));
      const state=await api<TableState>("/api/table",host.token);
      audit(state);
      const saved=getCampaignPlay(host.state.campaign.id);
      const area=state.plan!.areas.find(a=>a.id===state.play.progress.currentAreaId)!;
      const d=state.play.session.decision;
      const puzzle=state.plan!.preparation!.puzzles.find(p=>p.areaId===area.id);
      const stop=(why:string)=>{
        count(`${mode} ${why} at ${area.id}`);
        if(why!=="battle ready") record(host,tokens.size,mode,turn,why);
        if(why!=="battle ready") t.diagnostic(`${entry.id} ${hours} ${mode} ${why}: ${path.slice(-2).join(" / ")} -> ${d?.suggestions.join("|")}`);
      };
      if(network.mock.callCount()>calls){stop("provider");break;}
      if(state.combat?.active){stop("combat");break;}
      if(!d||!d.waitingPlayerIds.length){stop("no prompt");break;}
      const options=d.suggestions;
      const gate=state.plan!.mainStory.climax?.requiredBattle?.afterPuzzle;
      const lockArea=gate===undefined ? undefined : state.plan!.preparation?.puzzles[gate]?.areaId;
      if(nearby && mode==="related" && area.id===lockArea) assert.equal(d.nearby,undefined);
      const site=state.plan!.nearby?.find(r=>r.areaId===area.id);
      if(nearby && mode==="related" && area.id!==lockArea && site && !searched.has(area.id)){
        const menu=d.nearby;
        assert.ok(menu,`${entry.id} ${hours} ${area.id}: missing nearby choices`);
        if(!menu.options.some(o=>o.action==="open")){
          assert.ok(menu.options.some(o=>o.action==="look"));
          for(const id of d.waitingPlayerIds) await api(`/api/table/decisions/${d.id}/answer`,tokens.get(id),{kind:"explore",action:"look"});
          if(!site.cache) {
            const visit=getCampaignPlay(host.state.campaign.id).progress!.nearby!.find(r=>r.areaId===area.id)!;
            assert.ok(visit.seen.length>0 && !visit.armed);
            searched.add(area.id);
            sites++;
          }
          turn--;
          continue;
        }
        assert.ok(menu.options.some(o=>o.action==="inspect"));
        const [first,...readers]=d.waitingPlayerIds;
        await api(`/api/table/decisions/${d.id}/answer`,tokens.get(first),{kind:"explore",action:"open"});
        for(const id of readers) await api(`/api/table/decisions/${d.id}/answer`,tokens.get(id),{kind:"explore",action:"inspect"});
        const check=(await api<TableState>("/api/table",host.token)).play.session.decision!;
        assert.deepEqual(check.waitingPlayerIds,readers);
        die=.99;
        for(const id of readers) await api(`/api/table/decisions/${check.id}/answer`,tokens.get(id),{kind:"roll"});
        const inspected=await api<TableState>("/api/table",host.token);
        audit(inspected);
        const restored=inspected.play.session.decision!;
        assert.deepEqual(restored.suggestions,options);
        const visit=getCampaignPlay(host.state.campaign.id).progress!.nearby!.find(r=>r.areaId===area.id)!;
        assert.equal(visit.status,visit.armed?"understood":"opened");
        if(visit.armed){
          for(const id of restored.waitingPlayerIds) await api(`/api/table/decisions/${restored.id}/answer`,tokens.get(id),
            id===first?{kind:"explore",action:"bypass"}:{kind:"pass"});
          assert.equal(getCampaignPlay(host.state.campaign.id).progress!.nearby!.find(r=>r.areaId===area.id)?.status,"bypassed");
        }
        searched.add(area.id);
        sites++;
        turn--;
        continue;
      }
      if(mode==="refusal" && options.includes("Confront the opposition") && !d.skillCheck && path.at(-1)==="roll"){
        assert.ok(options.includes("Step back for now"));
        assert.ok(!saved.narrative?.passages?.some(p=>p.grant));
        assert.ok(!options.some(s=>s.startsWith("Travel to ")));
        record(host,tokens.size,mode,turn,"refused");
        refusals++;
        break;
      }
      if(d.skillCheck){
        assert.equal(d.waitingPlayerIds.length,d.skillCheck.skill==="perception"?2:Math.min(tokens.size,3));
      }
      if(options.includes(state.plan!.mainStory.climax?.requiredBattle?.warning?.confront??"")){
        if(nearby && mode==="related") assert.equal(searched.size,state.plan!.nearby!.filter(r=>r.areaId!==lockArea).length);
        const stations=state.plan!.preparation!.puzzles.length;
        if(mode==="mistake"||mode==="compare") assert.equal(attempted.size,stations);
        const bypass=mode==="mistake";
        assert.equal(saved.narrative?.mechanisms?.filter(m=>m.outcome===(bypass?"bypassed":"solved")).length,stations);
        assert.ok(!saved.narrative?.actions?.some(a=>a.status==="deferred"||a.status==="interrupted"));
        // Combat isn't a suggestion prompt. Exercise the engine separately,
        // then test each victory option against a copy of this table's memory.
        const plan=saved.plan!,progress=saved.progress!,witnesses=[...tokens.keys()];
        const seed=48091+completed;
        const battle=routeCombat(plan,state.characters,"standard",seed,false,!bypass);
        count(battle.outcome);
        const won=battle.outcome==="victory";
        const menu=victoryDecision(plan,saved.narrative,["climax"],progress,won,witnesses);
        if(!won) assert.equal(menu,undefined);
        else {
          assert.equal(menu?.suggestions.length,2);
          // Counterfactuals on the same pre-choice snapshot. Defeating the
          // opposition alone cannot decide how to spend a shared resource.
          const seats=witnesses.slice(0,2),names=seats.map(id=>state.characters.find(h=>h.playerId===id)!.name);
          const conflict={party:true,results:[],actions:menu!.suggestions.map((text,i)=>({
            text,actionId:`conflict-${i}`,playerId:seats[i],suggestionIndex:i}))};
          const claims=conflict.actions.map(({text},action)=>({action,status:"resolved" as const,
            quote:objectivePassage(text,plan.mainStory.climax!.routes![action].objective!,names[action])!}));
          const view={areaId:area.id,location:area.name,witnesses};
          assert.ok(objectiveError(saved,area.id,["climax"],true,conflict,claims,names));
          assert.equal(achieved(plan,view,conflict,claims,undefined,true,names,progress.revision),undefined);
          assert.equal(achieved(plan,view,conflict,[],undefined,true,names,progress.revision),undefined);
          assert.equal(preparedEnding(saved,progress,["climax"],true,witnesses),undefined);
          assert.equal(victoryDecision(plan,saved.narrative,["climax"],progress,false,witnesses),undefined);
          for(const [route,text] of menu!.suggestions.entries()){
            const hero=state.characters.find((_,i)=>battle.finale!.endingHp[i]>0)!;
            const narrative=structuredClone(saved.narrative!);
            const objective=plan.mainStory.climax!.routes![route].objective!;
            const quote=objectivePassage(text,objective,hero.name)!;
            const round={party:true,actions:[{playerId:hero.playerId!,text,actionId:"end",suggestionIndex:route}],results:[]};
            const outcomes=[{action:0,quote,status:"resolved" as const}];
            assert.equal(achieved(plan,view,round,outcomes,undefined,false,[hero.name],progress.revision),undefined);
            narrative.finale=achieved(plan,{areaId:area.id,location:area.name,witnesses},round,outcomes,undefined,true,[hero.name],progress.revision);
            trackActions(narrative,area.name,round,outcomes,undefined,false,false,witnesses,[hero.name]);
            const ending=preparedEnding({...saved,narrative},progress,["climax"],true,witnesses);
            assert.equal(ending?.evidence,objective.result,`${entry.id} ${hours} ${mode} ending ${route}`);
            const coda=plan.prepared?.conversationCoda;
            if(coda && mode==="related") {
              const conversation=structuredClone(narrative);
              const areaId=plan.npcs[coda.npc].areaId;
              const answer=plan.areas.find(a=>a.id===areaId)!.observations!.find(o=>o.factId===coda.factId)!;
              (conversation.ledger??=[]).push({kind:"discovery",subject:answer.subjects[0],quote:answer.finding,
                factId:coda.factId,areaId,witnesses});
              const recognized=preparedEnding({...saved,narrative:conversation},progress,["climax"],true,witnesses,state.characters);
              assert.ok(recognized?.epilogue.includes(coda.text),`${entry.id}: missing conversation callback`);
              assert.equal(recognized?.evidence,objective.result);
            }
            if(bypass) for(const p of plan.preparation!.puzzles)
              assert.ok(ending?.epilogue.includes(p.mechanics!.brokenSpare!));
            endings++;
          }
        }
        record(host,tokens.size,mode,turn,"battle ready",battle,seed);
        completed++;
        stop("battle ready");break;
      }
      const obs=area.observations??[];
      const lead=(i:number)=>options.indexOf(obs[i]?.commands?.[0]??"");
      const travel=options.findIndex(s=>s.startsWith("Travel to "));
      const reads=puzzle?.writtenSources?.map(s=>options.indexOf(`Read the ${s}`)).filter(i=>i>=0)??[];
      const step=options.findIndex(s=>puzzle?.mechanics?.steps?.includes(s));
      const study=d.suggestionSkills?.indexOf("perception")??-1;
      let picks:number[];
      if(step>=0 && !attempted.has(area.id) && (mode==="mistake"||mode==="compare")){
        attempted.add(area.id);
        const wrong=options.findIndex((s,i)=>i!==step && (puzzle!.mechanics!.socketBoard ?
          s.startsWith("Place the peg") : puzzle!.mechanics!.moves!.some(m=>m.action===s && m.locksUntilBypass)));
        picks=[mode==="mistake"?wrong:options.indexOf("Compare the clues")];
      }
      else if(d.firstChoice && step<0 && mode==="mistake") picks=[0];
      else if(turn===0) picks=mode==="same"?[lead(3)]:mode==="split"?[lead(0),lead(3),lead(3)]:mode==="mixed"?[0,1,2]:[lead(0),lead(2),lead(3)];
      else if(turn===1 && area.id===state.plan!.openingAreaId)
        picks=mode==="related"?[lead(4),lead(1),lead(5)]:mode==="same"?[lead(5)]:mode==="mixed"?[study,study,lead(3)]:[lead(4),lead(4),lead(5)];
      else if(travel>=0) picks=[travel];
      else if(d.suggestionSkills?.includes("persuasion")) picks=[d.suggestionSkills.indexOf("persuasion")];
      else if(step>=0) picks=[step];
      else if(reads.length) picks=mode==="same"?[reads[0]]:reads;
      else picks=mode==="same"?[0]:[0,1,1];
      if(!d.skillCheck&&picks.some(i=>!options[i])){stop("missing choice");break;}
      const chosen=d.waitingPlayerIds.map((_,i)=>picks[i%picks.length]);
      turns++;
      path.push(d.skillCheck?"roll":(d.firstChoice?[chosen[0]]:chosen).map(i=>options[i]).join("+"));
      const responders=d.firstChoice ? d.waitingPlayerIds.slice(-1) : d.waitingPlayerIds;
      if(step>=0) assert.ok(d.firstChoice,`${entry.title}: expected one operator for ${options[step]}`);
      if(mode==="mistake" && options.includes("Step away")){
        assert.ok(d.firstChoice);
        await api(`/api/table/decisions/${d.id}/answer`,tokens.get(d.waitingPlayerIds[0]),
          {kind:"suggestion",index:options.indexOf("Step away")});
        assert.equal(getCampaignPlay(host.state.campaign.id).session.decision?.id,d.id);
      }
      if(d.firstChoice && mode==="mixed" && d.waitingPlayerIds.length>=3) {
        await api(`/api/table/decisions/${d.id}/answer`,tokens.get(d.waitingPlayerIds[1]),{kind:hours%2?"pass":"nothing"});
      }
      for(const [i,id] of responders.entries()){
        // Two successes, a tie, one success, then two failures.
        const perception=[[.55,.99],[.99,.99],[.01,.99],[.01,.01]];
        die=d.skillCheck?.skill==="perception" ? perception[hours-1][i] :
          d.skillCheck?.skill==="persuasion" && (mode==="refusal" || mode==="mixed" && i===0) ? .01 : .99;
        const view=await api<TableState>("/api/table",tokens.get(id));
        const own=view.play.session.decision!;
        const index=own.suggestions.indexOf(options[chosen[i]]);
        if(!d.skillCheck) assert.ok(index>=0);
        await api(`/api/table/decisions/${d.id}/answer`,tokens.get(id),d.skillCheck?{kind:"roll"}:{kind:"suggestion",index});
      }
      if(travel>=0 && picks.every(i=>i===travel)) for(const id of d.rotation?.followerIds??[])
        await api(`/api/table/decisions/${d.id}/follow`,tokens.get(id),{leaderId:d.waitingPlayerIds[0]});
      if(d.skillCheck?.skill==="perception"){
        await new Promise(resolve=>setImmediate(resolve));
        const finished=await api<TableState>("/api/table",host.token);
        const text=finished.messages.at(-1)!.content;
        const task=state.plan!.mainStory.milestones[0].skillChallenges![0];
        const best=state.characters.find(h=>h.playerId===responders[1])!.name;
        assert.equal(text.split(task.success).length,hours===4?1:2,text);
        assert.equal(text.includes(`${best} spots it first.`),hours===1,text);
        if(hours===4) assert.equal(text.split(task.setback).length,2,text);
        if(hours===3) assert.ok(text.includes(task.sharedMiss!),text);
        if(hours===2) assert.ok(!text.includes("spots it first"),text);
      }
      if(d.skillCheck?.skill==="persuasion"){
        await new Promise(resolve=>setImmediate(resolve));
        const finished=await api<TableState>("/api/table",host.token);
        const text=finished.messages.at(-1)!.content;
        assert.equal(text.split("for passage.").length,mode==="mixed"?3:2,text);
        assert.equal(text.split("agree to let the party through.").length,mode==="refusal"?1:2,text);
      }
      if(d.firstChoice){
        const operator=responders[0];
        const receipts=getCampaignPlay(host.state.campaign.id).narrative?.actions?.filter(a=>
          a.location===area.name && a.intent===options[picks[0]]);
        assert.deepEqual(receipts?.map(a=>a.playerId),[operator]);
        const stale=await app.inject({method:"POST",url:`/api/table/decisions/${d.id}/answer`,
          headers:{authorization:`Bearer ${tokens.get(d.waitingPlayerIds[0])}`},payload:{kind:"suggestion",index:(picks[0]+1)%options.length}});
        assert.equal(stale.statusCode,409);
      }
      if(turn===turnLimit-1) stop("turn limit");
    }
  }
  t.diagnostic(JSON.stringify(score.report()));
  t.diagnostic(JSON.stringify({classics,completed,refusals,turns,endings,sites,checks,...Object.fromEntries(stops)}));
  assert.ok(checks.facts>0 && checks.passages>0);
  assert.equal(checks.blocked+checks.earlyReveals+checks.uncited+checks.adjacentRepeats+checks.spent,0);
  assert.equal(completed,stories.reduce((n,s)=>n+(modes.length-1)*s.supportedHours.length,0));
  assert.equal(refusals,stories.reduce((n,s)=>n+s.supportedHours.filter(h=>h>=3).length,0));
  assert.equal(network.mock.callCount(),0);
});
