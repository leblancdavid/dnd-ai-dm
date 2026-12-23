import type {CampaignPlan,CampaignPlay,Character,NearbyAction,PlayerDecision,CampaignDifficulty} from "@dnd/shared";
import {simulationRng} from "./combat-simulation";
import {finalLock,nearbyMenu,nearbyRound,resolveNearby} from "./nearby";
import {resolveSkillCheck} from "./exploration-checks";

export type TrapPolicy="cautious"|"mixed"|"reckless";
export function simulateExploration(plan:CampaignPlan,difficulty:CampaignDifficulty,seed:number,policy:TrapPolicy){
  const stats={policy,sites:0,armed:0,detected:0,triggered:0,savesPassed:0,savesFailed:0,damage:0,minutes:0,avoided:0};
  const play:CampaignPlay={plan,session:{status:"active",number:1,difficulty,decision:null},
    progress:{currentAreaId:plan.openingAreaId,revision:0,visitedAreaIds:[],elapsedMinutes:0,quests:[],exploration:[],travelledPaths:[]}};
  const rng=simulationRng(seed^0x47af11);
  const patrol=plan.oneOffRoute?.find(b=>b.kind==="combat" && b.index!==plan.mainStory.climax?.encounterIndex);
  const split=patrol?plan.areas.findIndex(a=>a.id===plan.encounters[patrol.index].areaId):-1;
  function visit(heroes:readonly Character[],beforePatrol:boolean){
    const party=[...heroes];
    for(const [i,area] of plan.areas.entries()){
      if((i<split)!==beforePatrol || finalLock(plan,area.id) || !plan.nearby?.some(r=>r.areaId===area.id && r.cache)) continue;
      play.progress!.currentAreaId=area.id;
      stats.sites++;
      const playerIds=party.map(h=>h.playerId!);
      const decision:PlayerDecision={id:"preview",playerId:null,question:"Explore?",suggestions:[],partyPlayerIds:playerIds,answers:[]};
      const act=(choices:NearbyAction[])=>{
        decision.answers=playerIds.map((playerId,j)=>({playerId,input:choices[j]?{kind:"explore",action:choices[j]}:{kind:"pass"}}));
        const {round,resume}=nearbyRound(play,decision,party);
        for(const action of round.actions){
          if(!action.plannedCheck) continue;
          const hero=party.find(h=>h.playerId===action.playerId)!;
          const {check,summary}=resolveSkillCheck(hero,action.plannedCheck,difficulty,null,false,0,false,false,null,rng);
          round.results.push({playerId:action.playerId,skill:action.plannedCheck.skill,summary,total:check.total,success:check.success});
        }
        const {updated,saved}=resolveNearby(play,resume,round,party,undefined,rng);
        if(saved!==undefined) stats[saved?"savesPassed":"savesFailed"]++;
        if(updated){
          const index=party.findIndex(h=>h.id===updated.id);
          stats.damage+=party[index].hp-updated.hp;
          party[index]=updated;
        }
      };
      act(["look"]);
      act(policy==="cautious"?["search","inspect"]:policy==="mixed"?["open","inspect"]:["open"]);
      const options=nearbyMenu(play,decision)?.options??[];
      const has=(action:NearbyAction)=>options.some(o=>o.action===action);
      const site=play.progress!.nearby!.find(s=>s.areaId===area.id)!;
      if(site.armed && (site.status==="noticed" || site.status==="understood")) stats.detected++;
      if(has("open")) act(policy==="reckless"?["open"]:has("bypass")?["bypass"]:["leave"]);
      const state=play.progress!.nearby!.find(s=>s.areaId===area.id)!;
      if(state.armed){
        stats.armed++;
        if(state.status==="triggered") stats.triggered++;
        else stats.avoided++;
      }
      stats.minutes=play.progress!.activityMinutes??0;
    }
    return party;
  }
  return {stats,visit};
}
