import type { BattleMission, CampaignDifficulty, CombatState, EncounterLayout } from "@dnd/shared";

// Rounds before earned cover, indexed by the prepared opposition's level
// and 2–8 seats. Enemy mixes change in steps; another seat can also add
// another defender. Never shorten a clock because a hero was injured.
const rescueRounds:Record<number,Record<"standard"|"challenging",readonly number[]>>={
  2:{standard:[5,4,4,3,4,3,3],challenging:[4,3,3,2,3,3,3]},
  3:{standard:[5,6,6,7,4,3,3],challenging:[4,5,4,6,3,3,3]},
  4:{standard:[5,6,6,6,5,4,4],challenging:[4,6,4,6,5,4,3]},
  5:{standard:[3,5,5,5,5,4,4],challenging:[3,4,4,4,5,4,3]},
};

export function rescueDeadline(players:number,difficulty:CampaignDifficulty,cover:boolean,rosterLevel?:number) {
  if(rosterLevel && difficulty!=="story"){
    const rounds=rescueRounds[rosterLevel]?.[difficulty][players-2];
    if(rounds) return rounds+Number(cover);
  }
  // Keep existing plans, custom missions and Story clocks unchanged.
  return {story:7,standard:4,challenging:3}[difficulty]+(players===2 ? 2 : players===6 ? 1 : 0)+(cover?1:0);
}

/** Snapshot the clock and workload at initiative. Later withdrawals never
 * reduce the number of objects that were at risk. */
export function missionLayout(layout:EncounterLayout,mission:BattleMission,players:number,
    difficulty:CampaignDifficulty,allowTasks:boolean):EncounterLayout {
  const cover=layout.zones.find(z=>z.id===layout.partyStart)?.halfCover;
  const byRound=rescueDeadline(players,difficulty,!!cover,mission.rosterLevel);
  const count=allowTasks && players>=6 ? (players===6 ? 2 : 3)-(difficulty==="story"?1:0) : 0;
  const tasks=mission.actions.slice(0,count).map((name,i)=>({
    kind:"use-object" as const,id:`mission-${i}`,name,zoneId:layout.partyStart,
  }));
  const existing=layout.tasks ?? [];
  if(layout.mission || existing.length+tasks.length>12 || existing.some(t=>tasks.some(m=>m.id===t.id)))
    throw Error("Cannot place mission tasks on this layout.");
  return {...layout,tasks:[...existing,...tasks],mission:{goal:mission.goal,byRound,taskIds:tasks.map(t=>t.id)}};
}

type Position=Pick<CombatState,"round"|"layout">;
export function taskInTime({layout,round}:Position,id:string) {
  const mission=layout?.mission;
  return !mission?.taskIds.includes(id) || round<=mission.byRound;
}

export function missionProgress({layout,round}:Position,victory=false) {
  const mission=layout?.mission;
  if(!mission) return;
  const tasks=layout.tasks?.filter(t=>mission.taskIds.includes(t.id)) ?? [];
  const done=tasks.filter(t=>t.completed).length,total=mission.taskIds.length;
  const result=(total>0 && done===total) || (victory && round<=mission.byRound) ? "saved" :
    done>0 || (victory && round===mission.byRound+1) ? "partial" : "lost";
  return {...mission,done,total,result,expired:round>mission.byRound,
    remaining:tasks.filter(t=>!t.completed && round<=mission.byRound)} as const;
}

export function missionBrief(state:Position) {
  const m=missionProgress(state);
  if(!m) return;
  if(m.result==="saved") return `${m.goal}. All tasks complete. You still need to win the battle.`;
  if(m.expired) return `${m.goal}. The deadline has passed. `+(m.done ? "A victory still saves part." :
    state.round===m.byRound+1 ? "Win this round for a partial rescue." : "The rescue is lost. You can still win the battle.");
  return `${m.goal}. Win by the end of round ${m.byRound}.`+(m.total ?
    ` Or finish these ${m.done?"remaining ":""}tasks by then at the starting point, one action each: ${m.remaining.map(t=>t.name).join("; ")}.` : "")+
    " One round late still saves part.";
}
