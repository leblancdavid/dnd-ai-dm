import { readFileSync } from "node:fs";
import { verifyReplay, type ReplayCase } from "./story-replay";
import { progressionTrace, settledPuzzles, storyProgression } from "./story-progression";
import { audiencePace } from "./one-off";
import { routeFocus } from "./turn-brief";

const explain=process.argv.includes("--progression");
const files=process.argv.slice(2).filter(arg=>arg!=="--progression");
if (!files.length) throw new Error("Supply one or more captured turn JSON files.");
let failed=0;
for (const file of files) {
  try {
    const replay:ReplayCase=JSON.parse(readFileSync(file,"utf8"));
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
