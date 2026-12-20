import type { SkillCheckRound } from "@dnd/shared";
import { buildTools, type ToolContext } from "./tools";
import { fail } from "./tool-result";
import { healingRequest } from "./story-effects";

// Keep this adapter scoped to a single shared round, including correction
// passes. Only the real spell resolver can spend slots or change vitality.
type Submission=SkillCheckRound["actions"][number] & {characterId:string};
export function simulationHealing(context:ToolContext,actions:Submission[],witnesses:string[]) {
  if(context.combat?.active || actions.length!==1) return;
  const [action]=actions;
  const request=healingRequest(context.party,action,witnesses);
  if(!request || request.caster.id!==action.characterId) return;
  const {caster,spell,target:{id:targetId}}=request;
  const party=context.party.slice();
  const tool=buildTools({...context,party,saveCharacter(hero) {
    const index=party.findIndex(h=>h.id===hero.id);
    if(index<0) throw Error("Unknown simulation hero");
    party[index]=hero;
  }},undefined,false,{freePlayCasterIds:[caster.id]}).cast_spell;
  let receipt:ReturnType<typeof tool.resolve>|undefined;
  const resolve=(input:Parameters<typeof tool.resolve>[0])=>{
    if(input.casterId!==caster.id || input.targetId!==targetId || input.spell!==spell ||
        Object.entries(input).some(([key,value])=>value!=null && !["casterId","targetId","spell","slotLevel"].includes(key)) ||
        input.slotLevel!==undefined && (spell==="spare_the_dying" || input.slotLevel!==1))
      return fail("Use the declared healing spell, caster and patient at base level.");
    if(receipt) return receipt;
    const result=tool.resolve(input);
    if(result.ok) {
      context.party.splice(0,party.length,...party);
      receipt=result;
    }
    return result;
  };
  return {tool:{...tool,resolve,execute:async(input:Parameters<typeof resolve>[0])=>resolve(input)},
    receipt:()=>receipt && {casterId:caster.id,targetId,spell,result:receipt}};
}
