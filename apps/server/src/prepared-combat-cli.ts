import { CampaignDifficultySchema, encounterMonsters, NewCampaignSchema, PREPARED_ADVENTURES } from "@dnd/shared";
import { encounterLayout, isMonsterKey } from "@dnd/rules-engine";
import { z } from "zod";
import { representativeCombat } from "./representative-combat";
import { generateScenario } from "./scenario";
import { teamBonus } from "./story-roster";
import { BENCHMARK_PARTY, benchmarkParty } from "./combat-benchmark-party";
import { reviewEncounterRoster } from "./campaign-encounter-review";

// Equal weight for each advertised table and party profile. Keep both
// branches so an attractive average can't hide a punishing paid bypass.
const [id,mode="standard",sample="50",start="1729"]=process.argv.slice(2);
const entry=PREPARED_ADVENTURES.find(a=>a.id===id);
if(!entry) throw new Error("Supply a catalog adventure ID, difficulty, trials per profile and seed.");
const difficulty=CampaignDifficultySchema.parse(mode);
const trials=z.coerce.number().int().min(1).max(10000).parse(sample);
const seed=z.coerce.number().int().min(0).max(4294967295).parse(start);
const tables=[];
for(const level of entry.levels) {
  const {plan}=await generateScenario(NewCampaignSchema.parse({preparedAdventure:id,storyLanguage:entry.language,
    oneOffHours:entry.hours,levelRange:{min:level,max:level},partyRange:{min:entry.minPlayers,max:entry.maxPlayers}}));
  const climax=plan.mainStory.climax!;
  const encounter=plan.encounters[climax.encounterIndex];
  for(let players=entry.minPlayers;players<=entry.maxPlayers;players++) {
    const monsters=encounterMonsters(encounter,players).map(kind=>{
      if(!isMonsterKey(kind)) throw new Error(`Unrecognized monster ${kind}`);
      return {kind,count:1};
    });
    for(const cover of climax.requiredBattle?.solveCover ? [false,true] : [false]) {
      const layout=encounterLayout(encounter.prep?.layout ?? "close-quarters");
      if(cover) layout.zones.find(z=>z.id===layout.partyStart)!.halfCover=true;
      const bonusRound=teamBonus(encounter,players)?.byRound;
      // A simulated win is of little use if start_combat would need a different roster.
      const review=reviewEncounterRoster({party:benchmarkParty(players,level,BENCHMARK_PARTY),layout,difficulty},
        monsters,{oneOffClimax:true,allowTrim:false});
      const result=representativeCombat({monsters,layout,difficulty},players,level,trials,seed,false,bonusRound);
      const table={level,players,cover,bonusRound,reviewFailure:review.reason,...result};
      tables.push(table);
      console.log(JSON.stringify({id,difficulty,trials,seed,monsters,...table}));
    }
  }
}
for(const cover of new Set(tables.map(t=>t.cover))) {
  const group=tables.filter(t=>t.cover===cover);
  const rows=group.flatMap(t=>t.parties.map(p=>p.metrics));
  const bonus=group.filter(t=>t.bonusRound);
  const mean=(key:keyof typeof rows[number])=>rows.reduce((sum,r)=>sum+r[key],0)/rows.length;
  const worst=group.reduce((a,b)=>a.average.wins<b.average.wins?a:b);
  console.log(JSON.stringify({summary:{id,difficulty,seed,cover,battles:rows.length*trials,wins:mean("wins"),
    reviewFailures:group.filter(t=>t.reviewFailure).map(({level,players,reviewFailure})=>({level,players,reviewFailure})),
    deaths:mean("deaths"),rounds:mean("rounds"),firstRoundWins:mean("firstRoundWins"),close:mean("close"),
    allActed:mean("allActed"),seatParticipation:mean("seatParticipation"),
    allStandingWins:mean("allStandingWins"),winsNeedingRescue:mean("winsNeedingRescue"),
    bonusTables:bonus.length,bonusWinRate:bonus.length ? bonus.reduce((sum,t)=>sum+t.average.bonusWins,0)/bonus.length : null,
    unresolved:mean("unresolved"),worstTable:{level:worst.level,players:worst.players,wins:worst.average.wins}}}));
}
