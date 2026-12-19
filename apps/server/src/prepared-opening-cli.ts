import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { NewCampaignSchema, PREPARED_ADVENTURES } from "@dnd/shared";
import { generateScenario } from "./scenario";
import { localProposal } from "./story-local";
import { assessTurn, type ReplayCase } from "./story-replay";

// Counterfactual diagnostic only. Never replace recorded grades, make
// provider calls, or supply synthetic results when the new plan needs dice.
const [id,...files]=process.argv.slice(2);
const entry=PREPARED_ADVENTURES.find(a=>a.id===id);
if(!entry || !files.length) throw new Error("Supply a prepared adventure ID and captured opening turn files.");
const counts={accepted:0,check:0,fallback:0,otherArea:0,incompatible:0,rejected:0};
const hashes=new Set<string>();
for(const file of files) {
  const {before:t}:ReplayCase=JSON.parse(readFileSync(file,"utf8"));
  const players=t.party.length,level=t.party[0]?.level;
  const incompatible=()=>{
    counts.incompatible++;
    console.log(JSON.stringify({file,result:"incompatible"}));
  };
  if(t.view.areaId!==t.plan.openingAreaId) {
    counts.otherArea++;
    console.log(JSON.stringify({file,result:"otherArea"}));
    continue;
  }
  if(t.privateTurn || t.victory ||
      players<entry.minPlayers || players>entry.maxPlayers || !entry.levels.some(n=>n===level) ||
      t.party.some(h=>h.level!==level || !h.playerId || !t.view.witnesses.includes(h.playerId)) ||
      t.round.actions.some(a=>!t.party.some(h=>h.playerId===a.playerId && (!("characterId" in a) || a.characterId===h.id))) ||
      t.memory.actions?.some(r=>!t.round.actions.some(a=>a.actionId===r.actionId))) {
    incompatible();
    continue;
  }
  const {plan}=await generateScenario(NewCampaignSchema.parse({preparedAdventure:id,storyLanguage:entry.language,
    oneOffHours:entry.hours,levelRange:{min:level,max:level},partyRange:{min:players,max:players}}));
  const area=plan.areas.find(a=>a.id===plan.openingAreaId);
  if(!area || area.id!==t.view.areaId || area.name!==t.view.location || plan.mainStory.conflict!==t.plan.mainStory.conflict ||
      plan.preparation?.puzzles.some(p=>p.areaId===area.id)) {
    incompatible();
    continue;
  }
  const planHash=createHash("sha256").update(JSON.stringify(plan)).digest("hex");
  hashes.add(planHash);
  const proposal=localProposal({plan,area,memory:t.memory,party:t.party,results:t.round.results,
    actions:t.round.actions.map(a=>({...a,characterId:t.party.find(h=>h.playerId===a.playerId)!.id})),
    settled:new Set(),puzzleScene:false,battleWon:false});
  const verdict=proposal?.kind==="decision" ? assessTurn({...t,plan,text:proposal.text,
    question:proposal.prompt.question,update:proposal.prompt.story}) : undefined;
  const result=!proposal?"fallback":proposal.kind==="check"?"check":verdict?.accepted?"accepted":"rejected";
  counts[result]++;
  console.log(JSON.stringify({file,planHash,result}));
}
console.log(JSON.stringify({id,files:files.length,plans:hashes.size,...counts}));
if(counts.rejected || counts.incompatible || !hashes.size) process.exitCode=1;
