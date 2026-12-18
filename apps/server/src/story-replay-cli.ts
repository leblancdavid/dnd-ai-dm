import { readFileSync } from "node:fs";
import { verifyReplay, type ReplayCase } from "./story-replay";
import { progressionTrace, settledPuzzles, storyProgression } from "./story-progression";
import { audiencePace } from "./one-off";
import { routeFocus } from "./turn-brief";
import { dmGuide } from "./dm-guide";

const explain=process.argv.includes("--progression");
const guide=process.argv.includes("--guide");
const files=process.argv.slice(2).filter(arg=>arg!=="--progression" && arg!=="--guide");
if (!files.length) throw new Error("Supply one or more captured turn JSON files.");
let failed=0;
for (const file of files) {
  try {
    const replay:ReplayCase=JSON.parse(readFileSync(file,"utf8"));
    if (guide) {
      const t=replay.before;
      const here=t.view.areaId;
      const shared=t.party.every(h=>!h.playerId || t.view.witnesses.includes(h.playerId));
      const preview=here && shared && !t.privateTurn ? dmGuide({...t,here,settled:settledPuzzles(t.memory,t.progress)}) : undefined;
      console.log(JSON.stringify({file,guide:preview?.snapshot,characters:preview?.instructions.length,
        journeyOptions:preview?.journeys.map(({npc,to})=>({npc,to}))}));
    }
    if (explain) {
      const {plan,memory,progress,view,victory}=replay.before;
      const settled=settledPuzzles(memory,progress);
      const step=storyProgression(plan,memory,settled,view.areaId,victory);
      const {quietTurns,looping}=audiencePace(memory,view.witnesses);
      const siteObservations=routeFocus(plan,memory,view,step)?.observations;
      console.log(JSON.stringify({file,...progressionTrace(step,view.areaId),settled:[...settled],quietTurns,looping,siteObservations}));
    }
    verifyReplay(replay);
  } catch (error) {
    failed++;
    console.error(file,error instanceof Error ? error.message : error);
  }
}
console.log(JSON.stringify({turns:files.length,failed}));
if (failed) process.exitCode=1;
