import {createReadStream} from "node:fs";
import {createInterface} from "node:readline";
import {playthroughMetrics} from "./playthrough-metrics";

async function* lines(files:string[]){
  if(!files.length) throw Error("Supply one or more play-YYYY-MM-DD.jsonl files in UTC date order.");
  for(const file of files) yield* createInterface({input:createReadStream(file),crlfDelay:Infinity});
}
console.log(JSON.stringify(await playthroughMetrics(lines(process.argv.slice(2))),null,2));
