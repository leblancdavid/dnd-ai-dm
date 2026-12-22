import { CHRISTMAS_ADVENTURES, NewCampaignSchema, ONE_OFF_HOURS } from "@dnd/shared";
import { benchmarkParty } from "./combat-benchmark-party";
import { combatProfiles } from "./representative-combat";
import { generateScenario } from "./scenario";
import { routeCombat } from "./route-combat";

const args=process.argv.slice(2);
const hours=Number(args.find(a=>a.startsWith("--hours="))?.slice(8)??3);
if(!ONE_OFF_HOURS.some(h=>h===hours)) throw Error("Choose --hours=1, 2, 3 or 4.");
const policy=args.find(a=>a.startsWith("--traps="))?.slice(8);
if(policy!==undefined && policy!=="cautious" && policy!=="mixed" && policy!=="reckless")
  throw Error("Choose --traps=cautious, --traps=mixed or --traps=reckless.");
const review=args.includes("--review");
const recover=args.includes("--recover");
const attemptMedicine=args.includes("--medicine");
const protectMission=args.includes("--protect");
const profiles=Object.entries(combatProfiles).filter(([k])=>args.includes("--profiles") || k==="balanced");
const [count="50",base="48091",levelText="3",sizes="6,7,8",id=CHRISTMAS_ADVENTURES[0].id]=
  args.filter(a=>!a.startsWith("--hours=") && !a.startsWith("--traps=") && !["--review","--profiles","--medicine","--protect","--recover"].includes(a));
const trials=Number(count),seed=Number(base),level=Number(levelText);
if(!Number.isSafeInteger(trials) || trials<1 || !Number.isSafeInteger(seed) || seed<0 || seed+trials>2**32 ||
   !CHRISTMAS_ADVENTURES.some(entry=>entry.id===id)) throw Error("Expected trials, seed, level, player counts and ready adventure ID");
for(const players of sizes.split(",").map(Number)) {
  const {plan}=await generateScenario(NewCampaignSchema.parse({preparedAdventure:id,oneOffHours:hours,
    partyRange:{min:players,max:players},levelRange:{min:level,max:level},storyLanguage:"children"}));
  for(const [profile,classes] of profiles) {
    const heroes=benchmarkParty(players,level,classes);
    for(const difficulty of ["story","standard","challenging"] as const)
      for(let i=0;i<trials;i++) for(const fightPatrol of (hours>=3?[false,true]:[false])) for(const cover of [false,true]) {
        const result=routeCombat(plan,heroes,difficulty,seed+i,fightPatrol,cover,review,attemptMedicine,protectMission,policy,recover);
        const fullSuccess=result.outcome==="victory" && result.finale?.objective?.result==="saved";
        console.log(JSON.stringify({id,hours,players,level,difficulty,profile,seed:seed+i,fightPatrol,cover,review,recover,attemptMedicine,protectMission,fullSuccess,...result}));
      }
  }
}
