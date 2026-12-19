import {readFileSync} from "node:fs";
import {rehearsalReport} from "./rehearsal-report";

const [schedule,results]=process.argv.slice(2);
if(!schedule || !results) throw new Error("Supply schedule.json and results.jsonl");
const read=(file:string)=>readFileSync(file,"utf8").replace(/^\uFEFF/,"");
const rows=read(results).split(/\r?\n/).filter(l=>l.trim()).map(l=>JSON.parse(l));
console.log(JSON.stringify(rehearsalReport(JSON.parse(read(schedule)),rows),null,2));
