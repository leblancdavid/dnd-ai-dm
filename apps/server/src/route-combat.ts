import { canTakeCombatAction, encounterLayout, isMonsterKey, missionProgress } from "@dnd/rules-engine";
import { encounterMonsters, type CampaignDifficulty, type CampaignPlan, type Character } from "@dnd/shared";
import { simulateBattle,simulatePatrolHealing } from "./combat-simulation";
import { missionField, reviewPreparedRoster } from "./campaign-encounter-review";
import { earnedTeamBonus } from "./story-roster";
import {simulateExploration,type TrapPolicy} from "./nearby-simulation";

// Pair the same finale rolls across routes. Never give a downed hero
// free healing to satisfy the simulator's conscious-party precondition.
export function routeCombat(plan:CampaignPlan,heroes:Character[],difficulty:CampaignDifficulty,seed:number,
    fightPatrol:boolean,cover:boolean,review=false,attemptMedicine=false,protectMission=false,policy?:TrapPolicy,recover=false) {
  if(plan.partyRange && (heroes.length<plan.partyRange.min || heroes.length>plan.partyRange.max))
    throw Error("Benchmark party is outside the prepared roster range.");
  const final=plan.mainStory.climax?.encounterIndex;
  const fights=plan.oneOffRoute?.filter(b=>b.kind==="combat").map(b=>b.index);
  if(final===undefined || fights?.at(-1)!==final ||
      !(fights.length===1 && !fightPatrol || fights.length===2 && fights[0]!==final))
    throw Error("Expected a finale and, when requested, a preceding patrol");
  const exploration=policy && simulateExploration(plan,difficulty,seed,policy);
  const traps=exploration?.stats;
  let party:readonly Character[]=exploration?exploration.visit(heroes,true):heroes;
  function fight(index:number,halfCover:boolean,battleSeed:number) {
    const encounter=plan.encounters[index];
    const proposed=encounterMonsters(encounter,party.length).map(kind=>{
      if(!isMonsterKey(kind)) throw Error(`Unknown monster ${kind}`);
      return {kind,count:1};
    });
    const layout=encounterLayout(encounter.prep?.layout ?? "close-quarters");
    if(halfCover) layout.zones.find(z=>z.id===layout.partyStart)!.halfCover=true;
    const checked=review && reviewPreparedRoster({party,difficulty,layout},proposed,index===final,encounter,fightPatrol && index===final);
    if(checked && !checked.monsters) return {blocked:checked.reason,index};
    const monsters=checked ? checked.monsters! : proposed;
    const acted=new Set<string>();
    const startingHp=party.map(h=>h.hp);
    const bonus=encounter.prep?.challenge?.teamBonus;
    const mission=encounter.prep?.mission;
    let endState:import("@dnd/shared").CombatState|undefined;
    let bonusEarned=false;
    const result=simulateBattle({party,monsters,difficulty,attemptMedicine,protectMission,
      layout:mission ? missionField({layout,party,difficulty,monsters},mission,review) : layout,
      observeTurn(actor){if(canTakeCombatAction(actor)) acted.add(actor.id);},
      observeEnd(next,state){
        party=next;
        endState=state;
        if(bonus && party.length>=bonus.minPlayers) bonusEarned=earnedTeamBonus(state,bonus.byRound);
      },
    },"average",battleSeed);
    const objective=endState && result.outcome==="victory" ? missionProgress(endState,true) : undefined;
    return {...result,objective,...(bonus && party.length>=bonus.minPlayers && {bonusEarned:result.outcome==="victory" && bonusEarned}),
      roster:monsters.flatMap(m=>Array<string>(m.count).fill(m.kind)),
      startingHp,endingHp:party.map(h=>h.hp),allActed:party.every(h=>acted.has(h.id))};
  }
  const patrol=fightPatrol ? fight(fights[0],false,(seed+0x9e3779b9)>>>0) : undefined;
  if(patrol && "blocked" in patrol) return {traps,...patrol,outcome:"blocked-roster"};
  if(patrol && patrol.outcome!=="victory") return {traps,patrol,outcome:patrol.outcome};
  if(patrol?.deaths) return {traps,patrol,outcome:"patrol-casualty"};
  const recovery=patrol && recover?simulatePatrolHealing(party,seed):undefined;
  if(recovery) party=recovery.party;
  const healing=recovery?.casts;
  if(party.some(h=>h.hp<=0)) return {traps,patrol,healing,outcome:"recovery-needed"};
  if(exploration) party=exploration.visit(party,false);
  const finale=fight(final,cover,seed);
  if("blocked" in finale) return {traps,patrol,healing,...finale,outcome:"blocked-roster"};
  return {traps,patrol,healing,finale,outcome:finale.outcome};
}
