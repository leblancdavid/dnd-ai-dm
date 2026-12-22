import {lifeAtZero} from "@dnd/rules-engine";
import type {Character} from "@dnd/shared";
import {buildTools,type ToolContext} from "./tools";

// The caller selects the local party and authorizes the caster. Stage all
// writes so that a rejected cast never consumes a slot or changes vitality.
export function castPartyHealing(context:Pick<ToolContext,"campaign"|"players"|"actor"|"rng">,
    heroes:readonly Character[],caster:Character,target:Character,spell:"cure_wounds"|"healing_word"){
  if(target.hp>=target.maxHp || lifeAtZero(target)?.status==="dead" || target.supplies?.carriedWildShape)
    return {ok:false as const,error:"Choose an injured living hero in their normal form."};
  const party=[...heroes];
  const cast={casterId:caster.id,targetId:target.id,spell,slotLevel:1};
  const result=buildTools({...context,party,combat:null,actingCharacter:caster,
    appendSummary(){},saveCombat(){throw Error("Unexpected combat during recovery");},
    saveCharacter(hero){
      const i=party.findIndex(h=>h.id===hero.id);
      if(i<0) throw Error("Unknown recovery participant");
      party[i]=hero;
    },
  },undefined,false,{freePlayCasterIds:[caster.id]}).cast_spell.resolve(cast);
  if(!result.ok) return result;
  return {ok:true as const,party,cast,result};
}
