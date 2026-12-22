import assert from "node:assert/strict";
import test from "node:test";
import {CampaignPlaySchema,NewCampaignSchema,PREPARED_ADVENTURES,characterSupplies,
  type PlayerDecision,type PlayerDecisionView} from "@dnd/shared";
import {generateScenario} from "../src/scenario";
import {campaignLobby} from "../src/campaign-lobby";
import {benchmarkParty} from "../src/combat-benchmark-party";
import {simulationRng} from "../src/combat-simulation";
import {nearbyMenu,nearbyRound,resolveNearby} from "../src/nearby";
import {resolveSkillCheck} from "../src/exploration-checks";
import {siteRequest,siteReturn} from "../src/site-graph";
import {conversationCoda,emptyMemory} from "../src/story-state";
import {rememberScene} from "../src/story-memory";
import {sceneDirection} from "../src/story-direction";

type Menu=NonNullable<PlayerDecisionView["nearby"]>["options"];
// Policies receive only a single player's options. In particular, no DC,
// armed flag, room definition, intended bypass or ally's draft is available.
function decide(options:Menu,risk:number,random:()=>number) {
  if(!options.length || random()<.12) return;
  const ranked=options.map(o=>({o,weight:random()+(o.action==="open"?risk:
    o.action==="leave"?.15:o.action==="bypass"?1:o.action==="mirror"?.9:0)}));
  return ranked.sort((a,b)=>b.weight-a.weight)[0].o;
}

test("independent explorers improvise from visible choices, then reload and revisit",async t=>{
  const score={runs:0,rounds:0,attempts:0,bound:0,unsafe:0,misbound:0,consequences:0,preserved:0,
    seats:0,participated:0,conflicts:0,traps:0,mirrors:0,reconsidered:0};
  for(const entry of PREPARED_ADVENTURES) {
    const input=NewCampaignSchema.parse({preparedAdventure:entry.id,oneOffHours:1,storyLanguage:entry.language,
      partyRange:{min:entry.minPlayers,max:entry.maxPlayers},levelRange:{min:3,max:3}});
    const initial=campaignLobby(input,await generateScenario(input)).play;
    for(const area of initial.plan!.nearby??[]) for(let seed=1;seed<=8;seed++) {
      if(!area.cache) continue;
      let play=structuredClone(initial);
      delete play.pendingOpening;
      play.session.status="active";
      const progress=play.progress!;
      progress.currentAreaId=area.areaId;
      if(!progress.visitedAreaIds.includes(area.areaId)) progress.visitedAreaIds.push(area.areaId);
      const party=benchmarkParty(2,3,["fighter","wizard"]);
      for(const h of party) h.supplies={...characterSupplies(h),inventory:[{item:"equipment:mirror-steel",quantity:1}]};
      const seats=party.map(h=>h.playerId!);
      const d:PlayerDecision={id:"survey",playerId:null,answers:[],partyPlayerIds:seats,suggestions:[],question:"What now?"};
      const choose=simulationRng(127*seed+score.runs),dice=simulationRng(571*seed+score.runs);
      const participants=new Set<string>();
      let awards=0,triggers=0;
      for(let step=0;step<8;step++) {
        d.answers=[];
        const menus=party.map(h=>nearbyMenu(play,d,h)?.options??[]);
        if(!menus.some(m=>m.length)) break;
        const actions=menus.map((options,i)=>{
          const picked=decide(options,i===0 && seed%2===0?.7:-.35,choose);
          if(!picked) return;
          if(picked.action!=="inspect" && picked.action!=="mirror") return picked.action;
          const text=picked.action==="mirror" ?
            `Use my mirror to examine ${picked.text.slice(8,-" with a steel mirror".length)}` :
            `I carefully examine ${picked.text.slice(8)}.`;
          const bound=siteRequest(options,text);
          score.attempts++;
          if(bound?.action===picked.action) score.bound++;
          const compound=text.replace(/\.$/,"")+" and open it";
          score.unsafe++;
          if(siteRequest(options,compound)) score.misbound++;
          return bound?.action;
        });
        if(actions.includes("open") && actions.some(a=>a && a!=="open")) score.conflicts++;
        d.answers=seats.map((playerId,i)=>({playerId,input:actions[i]?{kind:"explore",action:actions[i]}:{kind:"pass"}}));
        if(!actions.some(Boolean)) continue;
        const {resume,round}=nearbyRound(play,d,party);
        for(const a of round.actions) {
          if(a.nearby) participants.add(a.playerId);
          if(a.nearby==="mirror") score.mirrors++;
          if(a.nearby==="reconsider") score.reconsidered++;
          if(!a.plannedCheck) continue;
          const h=party.find(h=>h.playerId===a.playerId)!;
          const {check,summary}=resolveSkillCheck(h,a.plannedCheck,"standard",null,false,0,false,false,null,dice);
          round.results.push({playerId:a.playerId,skill:a.plannedCheck.skill,summary,success:check.success,total:check.total});
        }
        const result=resolveNearby(play,resume,round,party,undefined,dice);
        if(result.updated) party[party.findIndex(h=>h.id===result.updated!.id)]=result.updated;
        triggers+=result.events.filter(e=>e.name==="trap_save").length;
        awards+=Number(result.text.includes(area.cache.inside));
        assert.ok(triggers<=1 && awards<=1);
        score.rounds++;
        const before=siteReturn(play.plan,play.progress,area.areaId);
        const state=play.progress!.nearby;
        play=CampaignPlaySchema.parse(JSON.parse(JSON.stringify(play)));
        if(before) {
          score.consequences++;
          assert.deepEqual(play.progress!.nearby,state);
          if(before===siteReturn(play.plan,play.progress,area.areaId)) score.preserved++;
        }
      }
      score.traps+=triggers;
      score.seats+=seats.length;
      score.participated+=participants.size;
      score.runs++;
    }
  }
  t.diagnostic(JSON.stringify(score));
  assert.ok(score.runs && score.attempts && score.consequences && score.conflicts && score.traps && score.mirrors && score.reconsidered);
  assert.equal(score.bound,score.attempts);
  assert.equal(score.misbound,0);
  assert.equal(score.preserved,score.consequences);
});

test("narrated conversations affect the party ending; stale and absent speakers stay out",async()=>{
  for(const entry of PREPARED_ADVENTURES.filter(e=>"storyId" in e)) {
    const input=NewCampaignSchema.parse({preparedAdventure:entry.id,oneOffHours:1,storyLanguage:entry.language,
      partyRange:{min:entry.minPlayers,max:entry.maxPlayers},levelRange:{min:3,max:3}});
    const {plan}=await generateScenario(input);
    const party=benchmarkParty(2,3,["fighter","wizard"]);
    const witnesses=party.map(h=>h.playerId!);
    const coda=plan.prepared!.conversationCoda!;
    const area=plan.areas.find(a=>a.id===plan.openingAreaId)!;
    const view={areaId:area.id,location:area.name,witnesses};
    const answer=area.observations!.find(o=>o.factId===coda.factId)!;
    const first=area.observations!.find(o=>o.factId===answer.requiresFact)!;
    const before=rememberScene(emptyMemory(),view,first.finding,{fact:first.finding},[],plan);
    assert.equal(conversationCoda(plan,before,witnesses),undefined);
    const memory=rememberScene(before,view,answer.finding,{fact:answer.finding},[],plan);
    assert.equal(conversationCoda(plan,memory,witnesses),coda.text);
    assert.equal(conversationCoda(plan,memory,[...witnesses,"other"]),coda.text);
    memory.relationships=[{npc:coda.npc,hero:party[0].id,facet:"favor",quote:"A kindness.",witnesses:witnesses.slice(0,1)}];
    const direction=()=>sceneDirection(plan,memory,area.id,party,witnesses);
    assert.equal(direction(),undefined);
    memory.relationships[0].witnesses=witnesses;
    assert.equal(direction()?.reactions?.[0].hero,party[0].name);
    memory.relationships.push({npc:coda.npc,facet:"availability",availability:"absent",quote:"Gone.",witnesses});
    assert.equal(direction(),undefined);
    assert.equal(conversationCoda(plan,memory,witnesses),undefined);
    memory.relationships=[];
    memory.world=[{subject:"report",quote:"Corrected.",history:[answer.finding],witnesses}];
    assert.equal(conversationCoda(plan,memory,witnesses),undefined);
    memory.actions=["a","b"].map(actionId=>({actionId,playerId:witnesses[0],status:"failure",location:area.name,witnesses,intent:"Try"}));
    assert.match(direction()!.pace!,/stalled/);
    assert.deepEqual(direction()?.spotlight?.map(h=>h.name),[party[1].name]);
    assert.equal(sceneDirection(plan,memory,area.id,party,[witnesses[0]])?.spotlight,undefined);
    memory.actions[0].conflict="Unresolved";
    assert.match(direction()!.pace!,/competing/);
  }
});
