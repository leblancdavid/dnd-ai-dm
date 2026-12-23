import type {CampaignPlan,NarrativeMemory} from "@dnd/shared";
import {observationGraph} from "./story-graph";
import {command} from "./story-intent";
import {localContacts} from "./story-director";
import {ambiguousCustody,transfer} from "./story-operations";

export function keepsakeAction(plan:CampaignPlan,memory:NarrativeMemory,here:string,witnesses:string[],actor:string,text:string) {
  const request=transfer(text);
  if(!request || request.from || request.quantity || request.whole) return;
  return keepsakeOptions(plan,memory,here,witnesses).find(o=>{
    const target=transfer(o.label);
    return target && target.item===request.item && target.destination===request.destination &&
      (o.holderId ? o.holderId===actor && ["give","hand"].includes(request.verb)
        : ["take","collect"].includes(request.verb));
  });
}

// Offers are derived from witnessed evidence and current custody, never
// from a noun in the narration. Transfers go through normal adjudication.
export function keepsakeOptions(plan:CampaignPlan,memory:NarrativeMemory,here:string,witnesses:string[]) {
  const room=plan.areas.find(a=>a.id===here);
  const options:{label:string;holderId?:string;result:string;reply?:string}[]=[];
  if(!room || !witnesses.length || memory.finale || memory.scenes.some(s=>s.location===room.name && s.danger)) return options;
  for(const area of plan.areas) for(const source of area.observations??[]) {
    if(!source.keepsake || source.kind!=="inspect") continue;
    const {item,recipient,response}=source.keepsake;
    const key=command(item);
    if(!observationGraph(area,memory,witnesses).heard(source) || ambiguousCustody(plan,here,key,memory)) continue;
    const held=memory.custody?.find(c=>c.item===key);
    if(!held) {
      if(area.id===here && !memory.world?.some(f=>command(f.subject)===key))
        options.push({label:`Take the ${item}`,result:`takes the ${item}.`});
      continue;
    }
    const npc=plan.npcs[recipient];
    if(!held.holderId || held.areaId && held.areaId!==here || npc?.areaId!==here ||
        !witnesses.every(id=>held.witnesses.includes(id))) continue;
    const view={areaId:here,location:room.name,witnesses};
    const speaker=room.observations?.find(o=>o.publicReply && o.subjects[0]===npc.name);
    if(!speaker || !observationGraph(room,memory,witnesses).heard(speaker) ||
        !localContacts(plan,memory,view,npc.name).some(n=>n.index===recipient)) continue;
    options.push({label:`Hand the ${item} to ${npc.name}`,holderId:held.holderId,result:`hands the ${item} to ${npc.name}.`,reply:response});
  }
  return options;
}
