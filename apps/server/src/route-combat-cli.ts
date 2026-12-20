import { CHRISTMAS_ADVENTURES, NewCampaignSchema } from "@dnd/shared";
import { BENCHMARK_PARTY, benchmarkParty } from "./combat-benchmark-party";
import { generateScenario } from "./scenario";
import { routeCombat } from "./route-combat";

const args=process.argv.slice(2);
const review=args.includes("--review");
const [count="50",base="48091",levelText="3",sizes="6,7,8",id=CHRISTMAS_ADVENTURES[0].id]=args.filter(a=>a!=="--review");
const trials=Number(count),seed=Number(base),level=Number(levelText);
if(!Number.isSafeInteger(trials) || trials<1 || !Number.isSafeInteger(seed) || seed<0 || seed+trials>2**32 ||
   !CHRISTMAS_ADVENTURES.some(entry=>entry.id===id)) throw Error("Expected trials, seed, level, player counts and ready adventure ID");
for(const players of sizes.split(",").map(Number)) {
  const {plan}=await generateScenario(NewCampaignSchema.parse({preparedAdventure:id,oneOffHours:3,
    partyRange:{min:players,max:players},levelRange:{min:level,max:level},storyLanguage:"children"}));
  const heroes=benchmarkParty(players,level,BENCHMARK_PARTY);
  for(const difficulty of ["story","standard","challenging"] as const)
    for(let i=0;i<trials;i++) for(const fightPatrol of [false,true]) for(const cover of [false,true]) {
      const result=routeCombat(plan,heroes,difficulty,seed+i,fightPatrol,cover,review);
      console.log(JSON.stringify({id,players,level,difficulty,seed:seed+i,fightPatrol,cover,review,...result}));
    }
}
