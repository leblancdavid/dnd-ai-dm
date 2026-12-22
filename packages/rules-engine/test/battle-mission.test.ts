import { expect,it } from "vitest";
import { BattleMissionSchema, EncounterLayoutSchema } from "@dnd/shared";
import { encounterLayout, missionBrief, missionLayout, missionProgress, rescueDeadline, taskInTime } from "../src/index";

const mission=BattleMissionSchema.parse({goal:"Keep the ferry afloat",
  actions:["Plug the leak","Bail the water","Secure the line"],
  saved:"The ferry reaches port.",partial:"The passengers wade ashore.",lost:"The ferry sinks."});

it("scores timely victories, partial rescues and expired clocks separately",()=>{
  const base=encounterLayout("close-quarters");
  for(const [difficulty,round] of [["story",7],["standard",4],["challenging",3]] as const) {
    const layout=missionLayout(base,mission,4,difficulty,true);
    expect(layout.tasks).toHaveLength(0);
    expect(missionProgress({layout,round},true)?.result).toBe("saved");
    expect(missionProgress({layout,round:round+1},true)?.result).toBe("partial");
    expect(missionProgress({layout,round:round+2},true)?.result).toBe("lost");
    expect(missionBrief({layout,round})).not.toContain("tasks");
  }
  expect(base.mission).toBeUndefined();
  expect(missionProgress({layout:base,round:1})).toBeUndefined();
});

it("uses the prepared roster clock, honors cover and keeps legacy mission deadlines",()=>{
  for(const level of [2,3,4,5]) for(let n=2;n<=8;n++){
    const deadlines=(["story","standard","challenging"] as const).map(d=>{
      const base=rescueDeadline(n,d,false,level);
      expect(rescueDeadline(n,d,true,level)).toBe(base+1);
      expect(base).toBeGreaterThanOrEqual(2);
      expect(base).toBeLessThanOrEqual(9);
      return base;
    });
    expect(deadlines[0]).toBeGreaterThanOrEqual(deadlines[1]);
    expect(deadlines[1]).toBeGreaterThanOrEqual(deadlines[2]);
  }
  const field=encounterLayout("close-quarters");
  const calibrated=BattleMissionSchema.parse({...mission,rosterLevel:3});
  expect(missionLayout(field,mission,7,"standard",false).mission?.byRound).toBe(4);
  expect(missionLayout(field,calibrated,7,"standard",true).mission?.byRound).toBe(3);
  expect(missionLayout(field,calibrated,7,"standard",false).mission?.byRound).toBe(3);
});

it("keeps the earned cover round and completed rescues across a reload",()=>{
  const base=encounterLayout("close-quarters");
  base.zones.find(z=>z.id===base.partyStart)!.halfCover=true;
  const layout=missionLayout(base,mission,8,"challenging",true);
  expect(layout.mission?.byRound).toBe(4);
  expect(layout.tasks).toHaveLength(3);
  layout.tasks![0].completed=true;
  const copy=EncounterLayoutSchema.parse(JSON.parse(JSON.stringify(layout)));
  expect(taskInTime({layout:copy,round:4},"mission-1")).toBe(true);
  expect(taskInTime({layout:copy,round:5},"mission-1")).toBe(false);
  expect(taskInTime({layout:copy,round:5},"ordinary")).toBe(true);
  expect(missionProgress({layout:copy,round:6},true)?.result).toBe("partial");
  for(const t of copy.tasks!) t.completed=true;
  expect(missionProgress({layout:copy,round:6},true)?.result).toBe("saved");
  copy.mission!.taskIds[1]="missing";
  expect(EncounterLayoutSchema.safeParse(copy).success).toBe(false);
  expect(missionLayout(base,mission,8,"challenging",false).tasks).toHaveLength(0);
});
