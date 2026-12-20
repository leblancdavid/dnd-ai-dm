import { canTakeCombatAction, encounterLayout, isMonsterKey } from "@dnd/rules-engine";
import { encounterMonsters, type CampaignDifficulty, type CampaignPlan, type Character } from "@dnd/shared";
import { simulateBattle } from "./combat-simulation";

// Pair the same finale rolls across routes. Never give a downed hero
// free healing to satisfy the simulator's conscious-party precondition.
export function routeCombat(plan:CampaignPlan,heroes:Character[],difficulty:CampaignDifficulty,seed:number,
    fightPatrol:boolean,cover:boolean) {
  const final=plan.mainStory.climax?.encounterIndex;
  const fights=plan.oneOffRoute?.filter(b=>b.kind==="combat").map(b=>b.index);
  if(final===undefined || fights?.length!==2 || fights[1]!==final || fights[0]===final)
    throw Error("Expected a patrol followed by a finale");
  let party:readonly Character[]=heroes;
  function fight(index:number,halfCover:boolean,battleSeed:number) {
    const encounter=plan.encounters[index];
    const monsters=encounterMonsters(encounter,party.length).map(kind=>{
      if(!isMonsterKey(kind)) throw Error(`Unknown monster ${kind}`);
      return {kind,count:1};
    });
    const layout=encounterLayout(encounter.prep?.layout ?? "close-quarters");
    if(halfCover) layout.zones.find(z=>z.id===layout.partyStart)!.halfCover=true;
    const acted=new Set<string>();
    const startingHp=party.map(h=>h.hp);
    const result=simulateBattle({party,monsters,layout,difficulty,
      observeTurn(actor){if(canTakeCombatAction(actor)) acted.add(actor.id);},
      observeEnd(next){party=next;},
    },"average",battleSeed);
    return {...result,startingHp,endingHp:party.map(h=>h.hp),allActed:party.every(h=>acted.has(h.id))};
  }
  const patrol=fightPatrol ? fight(fights[0],false,(seed+0x9e3779b9)>>>0) : undefined;
  if(patrol && patrol.outcome!=="victory") return {patrol,outcome:patrol.outcome};
  if(patrol?.deaths) return {patrol,outcome:"patrol-casualty"};
  if(party.some(h=>h.hp<=0)) return {patrol,outcome:"recovery-needed"};
  const finale=fight(final,cover,seed);
  return {patrol,finale,outcome:finale.outcome};
}
