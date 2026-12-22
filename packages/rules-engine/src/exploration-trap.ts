import type {CampaignDifficulty,Character} from "@dnd/shared";
import {rollDice,savingThrow,type Rng} from "./dice";
import {skillCheckModifier} from "./skills";
import {savingThrowModifier} from "./character";
import {heroDifficultyClass} from "./difficulty";
import {hasHalflingLuck} from "./lineages";
import {combatClassFeatures,protectionAuraFor} from "./class-features";

export function trapProfile(party:readonly Pick<Character,"level">[],hours:number){
  const level=party.length?party.reduce((sum,h)=>sum+h.level,0)/party.length:2;
  // Equal weight to the supported ranges: 2–8 heroes and levels 2–5.
  const pressure=Math.max(0,Math.min(4,Math.round((party.length-2+2*(level-2))/3)));
  const minimum=Math.ceil(hours/2);
  const count=minimum+Math.round((hours+1-minimum)*pressure/4);
  return {pressure,count};
}

export function passiveTrapNotice(hero:Character,difficulty:CampaignDifficulty,pressure:number,advantage=false){
  const disadvantage=!!hero.supplies?.exhaustion;
  const score=10+skillCheckModifier(hero,"perception")+(advantage===disadvantage?0:advantage?5:-5);
  return score>=heroDifficultyClass(13+pressure,difficulty);
}

// Optional family adventures use nonlethal hazards. A wounded hero risks
// time instead of losing their next turn before the battle even starts.
export function explorationTrap(hero:Character,difficulty:CampaignDifficulty,
    effect:"impact"|"tangle"|"alarm"|"powder",pressure:number,rng?:Rng){
  const ability=effect==="powder"?"con":"dex";
  const advantage=ability==="dex" && combatClassFeatures(hero).dangerSense && !hero.supplies?.carriedWildShape;
  const disadvantage=(hero.supplies?.exhaustion??0)>=3;
  const save=savingThrow({modifier:savingThrowModifier(hero,ability)+(protectionAuraFor(hero)?.bonus??0),
    mode:advantage===disadvantage?"normal":advantage?"advantage":"disadvantage",
    dc:heroDifficultyClass(10+pressure,difficulty),lucky:hasHalflingLuck(hero.lineage),rng});
  const harsh=difficulty==="challenging";
  const damage=!save.success && difficulty!=="story" && hero.hp>1 && (effect==="impact" || harsh && effect==="tangle")
    ? rollDice(1,4+2*Math.floor(pressure/2)+(harsh?2:0),0,rng) : undefined;
  const amount=damage?Math.min(damage.total,hero.hp-1,Math.ceil(hero.maxHp/4)):0;
  const minutes=save.success?0:difficulty==="story"?1:effect==="impact" && amount?0:
    ((effect==="alarm"?5:effect==="powder"?3:2)+pressure)*(harsh?2:1);
  return {save,ability,damage,amount,minutes};
}
