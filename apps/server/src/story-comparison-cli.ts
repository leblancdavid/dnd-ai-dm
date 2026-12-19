import {readFileSync} from "node:fs";
import {compareScheduled,scheduledResults} from "./story-comparison";

const files=process.argv.slice(2);
if(files.length!==4) throw new Error("Supply baseline manifest, baseline JSONL, candidate manifest, candidate JSONL");
const arm=(i:number)=>scheduledResults(JSON.parse(readFileSync(files[i],"utf8")),readFileSync(files[i+1],"utf8"));
console.log(JSON.stringify(compareScheduled(arm(0),arm(2)),null,2));
