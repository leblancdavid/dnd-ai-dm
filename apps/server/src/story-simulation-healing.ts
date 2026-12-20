import type { SkillCheckRound } from "@dnd/shared";
import { buildTools, type ToolContext } from "./tools";
import { fail } from "./tool-result";

// Keep this adapter scoped to a single shared round, including correction
// passes. Only the real spell resolver can spend slots or change vitality.
type Submission=SkillCheckRound["actions"][number] & {characterId:string};
export function simulationHealing(context:ToolContext,actions:Submission[],witnesses:string[]) {
  if(context.combat?.active || actions.length!==1) return;
  const [action]=actions;
  const match=/^(?:cast|use) (cure wounds|healing word) on ([\p{L} ’'-]+)[.!]?$/iu.exec(action.text.trim());
  if(!match || action.plannedCheck || action.operation || !witnesses.includes(action.playerId)) return;
  const caster=context.party.find(h=>h.id===action.characterId && h.playerId===action.playerId);
  const targets=context.party.filter(h=>h.playerId && witnesses.includes(h.playerId) &&
    h.name.toLowerCase()===match[2].toLowerCase());
  if(!caster || targets.length!==1) return;
  const spell=match[1].toLowerCase()==="cure wounds" ? "cure_wounds" : "healing_word";
  const targetId=targets[0].id;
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
        input.slotLevel!==undefined && input.slotLevel!==1)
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
