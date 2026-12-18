import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { NewCampaignSchema } from "@dnd/shared";
import { campaignLobby } from "./campaign-lobby";
import { preparedArchive } from "./campaign-archive";
import { env } from "./env";
import { generateScenario, preparationModels } from "./scenario";

const [brief,output]=process.argv.slice(2);
if (!brief || !output) throw new Error("Supply a brief JSON file and a new private backup path.");
if (existsSync(output)) throw new Error("Choose a new output path. The existing backup was left intact.");
const input=NewCampaignSchema.parse(JSON.parse(readFileSync(brief,"utf8").replace(/^\uFEFF/,"")));
if (input.length!=="one-off") throw new Error("Advance preparation currently supports one-offs only.");
if (!input.preparedAdventure && env.mock && process.env.DM_MODE?.toLowerCase()!=="mock")
  throw new Error("Configure a provider or explicitly set DM_MODE=mock for a sample.");
const start=performance.now();
const generated=await generateScenario(input,stage=>console.error(stage));
const backup=preparedArchive(campaignLobby(input,generated));
writeFileSync(output,JSON.stringify(backup),{flag:"wx",mode:0o600});
console.log(JSON.stringify({title:backup.campaign.name,output,elapsedMs:Math.round(performance.now()-start),
  mode:env.dmMode,overrides:env.mock ? undefined : preparationModels(input.length)}));
