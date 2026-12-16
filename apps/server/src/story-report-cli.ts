import { readFileSync } from "node:fs";
import { storyReport } from "./story-report";

const files = process.argv.slice(2);
if (!files.length) throw new Error("Supply one or more autonomous JSONL logs, including --grade --seats --playable.");
const report = storyReport(files.map(f=>readFileSync(f,"utf8")));
console.log(JSON.stringify(report,null,2));
if (!report.simulationPassed) process.exitCode = 1;
