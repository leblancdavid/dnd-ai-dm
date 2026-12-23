import type { CampaignPlan, Scenario } from "@dnd/shared";
import type { AdventureStory } from "../one-off-framework";
const sides=["left","middle","right"] as const;
export type TabRepair={
  title:string;setup:string;orientation:string;wrong:string;clipTest:string;lidTest:string;
  // Each maintenance record identifies one fastener that must stay put.
  fasteners:readonly [typeof sides[number],typeof sides[number]];
  letter:string;reply:string;
};

export function tabRepair(t:TabRepair,areaId:string,purpose:string,result:string,bypass:string,cost:string):
  Scenario["blueprint"]["preparation"]["puzzles"][number] {
  const [a,b]=t.fasteners;
  if(a===b) throw Error("The two repair records must identify different fasteners.");
  const answer=sides.find(side=>!t.fasteners.includes(side))!;
  const step=`Press the ${answer} tab`;
  const clues=`The letter says ${t.letter} The reply says ${t.reply} Both clues are available without a roll.`;
  const compare="Which two tabs hold the glass? Leave both of those alone.";
  return {areaId,title:t.title,setup:`${t.setup} Backup: ${bypass}. The price: ${cost}`,
    writtenSources:["letter","reply"],clues,solution:`The ${a} and ${b} tabs hold the glass. ${step}.`,
    hints:{notice:"Read the letter and the reply about the glass.",compare},fallback:`${bypass}. ${cost}`,
    mechanics:{orientation:`To ${purpose}, ${t.orientation}`,rule:t.orientation,
      steps:[step],misconception:"The three tabs look alike but only one releases the lid.",
      partialFeedback:"See whether the glass or the lid moves with the tab.",distinguishingTest:compare,alternative:`Push the ${answer} tab.`,bypassCost:cost,
      proof:{evidence:clues,condition:`${step}.`,requirements:[[answer],["tab"]],result},
      moves:[...sides.map(side=>side===answer ? {at:0,action:step,effect:"advance" as const,response:result} :
        {at:0,action:`Press the ${side} tab`,effect:"test" as const,attempt:`presses the ${side} tab.`,locksUntilBypass:true as const,response:`The ${side} tab gives way. ${t.wrong}`}),
        ...sides.map(side=>({at:0,action:`Test the ${side} tab`,effect:"test" as const,attempt:`tests the ${side} tab.`,response:`The ${side} tab moves a hair. ${side===answer?t.lidTest:t.clipTest}`})),
        {at:0,action:bypass,effect:"bypass",response:cost}]}};
}

// Public objects only. The purpose comes from the route; how to use the
// device belongs to an inspection, and each clue to a separate reading.
export const lockDetails={
  sockets:"Three sockets sit beside a loose peg. The lock maker’s letter and a repairer’s reply are pinned here.",
  keys:"Three spring keys protrude from the lock. A plaque and a logbook sit beside them.",
  crossing:"Three tiled paths run to the lock. There’s a trail marker and a field journal at the fork.",
  echoes:"Bells and gongs hang from the lock. A score and a diary lie between them.",
};

// The target is public. The mapping from names to positions stays private.
export function focusScreen(story:AdventureStory,plan:Pick<CampaignPlan,"areas"|"preparation">,device?:keyof typeof lockDetails) {
  const puzzle=plan.preparation?.puzzles.at(-1);
  const area=plan.areas.find(a=>a.id===puzzle?.areaId);
  const m=puzzle?.mechanics;
  if(!puzzle || !area || area.id!=="final" || !m?.brokenSpare) return;
  const [keeper,job]=story.keeper;
  const original=area.description;
  if(!device) {
    // Upgrade only a known, unchanged legacy description.
    if(!puzzle.context?.startsWith(story.screen) || !original.includes(puzzle.context)) return;
    const intro=`${keeper}, the ${job}, looks up at the sound of your footsteps.`;
    const tune=original.includes(`${puzzle.context} ${story.tune} A spare`) ? ` ${story.tune}` : "";
    if(![story.stage,story.previousStage].some(stage=>stage &&
        original===`${stage}\n\n${intro} A folded note is tucked into the frame of a closed screen. ${puzzle.context}${tune} A spare ${m.brokenSpare} sits within reach.`)) return;
    device=m.socketBoard ? "sockets" : m.keyBank ? "keys" : tune ? "echoes" : "crossing";
    if(story.previousStage && original.startsWith(story.previousStage)) area.atmosphere=story.atmosphere[2];
  }
  const sources=puzzle.writtenSources;
  const speaker=area.observations?.find(o=>o.publicReply);
  const note=area.observations?.find(o=>o.commands?.includes("Read the note"));
  if(!speaker || !note || !sources || sources.length!==2 || area.observations!.length>=8) return;
  const repair=story.repair;
  const detail=repair?.device[device]??lockDetails[device];
  const overview=repair?.tabs?.title===puzzle.title ? `${story.screen} ${detail} A note hangs beside them.` :
    `${story.screen} ${detail} A folded note sticks out of the frame.`;
  if(overview.length>300) throw Error("Keep the screen inspection under 301 characters.");
  const board=m.socketBoard;
  const purpose=story.locks?.screen[2] ?? "open the screen";
  if(board?.wrongCommit==="lock" && board.reset==="free" && board.commit==="handle" &&
      puzzle.writtenSources?.join("|")==="letter|reply" &&
      [purpose,"open the screen"].some(goal=>m.orientation?.startsWith(`To ${goal}, find the ${story.symbols[1]} socket. Names in ABC order:`))) {
    const target=story.symbols[1],labels=[...story.symbols].sort();
    board.vocabulary={target,labels};
    m.orientation=`To ${purpose}, find the ${target} socket. The latch bears the ${target} mark. Three labels have fallen off: ${labels.join(", ")}. One peg fits all three sockets. Move it freely until you pull the handle. A wrong pull jams the lock.`;
  }
  const inspect=`Inspect the ${repair?.subject??"locked screen"}`;
  puzzle.context=overview;
  area.description=repair ? `${story.stage}\n\n${story.locks!.screen[0]}` :
    `${story.stage}\n\n${keeper}, the ${job}, looks up beside a locked screen. A guard rail lies folded at its base. ${story.locks?.screen[0]??"The screen blocks the levers."}`;
  area.observations!.push({kind:"inspect",factId:"lock-overview",onArrival:true,commands:[inspect],
    subjects:repair?[repair.subject]:["locked screen","screen"],finding:overview,question:"What do you examine first?",
    suggestions:[`Read the ${sources[0]}`,"Read the note"]});
  delete note.onArrival;
  speaker.suggestions=[inspect,"Discuss the next step"];
  if(area.geography?.sight===original) area.geography.sight=area.description;
}
