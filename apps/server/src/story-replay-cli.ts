import { readFileSync } from "node:fs";
import { verifyReplay } from "./story-replay";

const files=process.argv.slice(2);
if (!files.length) throw new Error("Supply one or more captured turn JSON files.");
let failed=0;
for (const file of files) {
  try {
    verifyReplay(JSON.parse(readFileSync(file,"utf8")));
  } catch (error) {
    failed++;
    console.error(file,error instanceof Error ? error.message : error);
  }
}
console.log(JSON.stringify({turns:files.length,failed}));
if (failed) process.exitCode=1;
