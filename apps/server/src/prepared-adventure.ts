import { PREPARED_ADVENTURES, ScenarioSchema, type NewCampaignSchema } from "@dnd/shared";
import { z } from "zod";
import glass from "./adventures/remembered-glass";
import star, { closeQuartersRosters } from "./adventures/christmas-star";
import { CHRISTMAS_STORIES } from "@dnd/shared/campaign-templates";
import { stories } from "./adventures/christmas-stories";
import { buildOneOff } from "./one-off-framework";

type Brief=z.output<typeof NewCampaignSchema>;
type Definition={
  scenario:unknown;
  rosters:Record<number,Record<number,Record<number,string[]>>>;
  settings:{label:string;detail:string}[];
  moods:{label:string;line:string}[];
};
const library={
  "remembered-glass":glass,"christmas-star":star,
};

// Keep the original adventure's reviewed tables independent. At level two
// a second support creature made three-hero wins unusually lethal.
const heavier=["animated_armor","animated_armor","flying_sword"];
const finaleRosters={...closeQuartersRosters,2:{...closeQuartersRosters[2],
  3:["flying_sword","homunculus"]},3:{...closeQuartersRosters[3],8:heavier}};
// Each option still represents three of the same story foes. Only the
// server can select one, after reviewing the actual party and earned cover.
const lighter=["animated_armor","flying_sword","homunculus"];
const blades=["flying_sword","flying_sword","flying_sword"];
const lightest=["flying_sword","flying_sword","homunculus"];
const reserves:Record<number,string[][]>={
  6:[lighter,blades,lightest,["animated_armor","homunculus","homunculus"]],
  7:[lighter,blades,lightest],
  8:[closeQuartersRosters[3][8],lighter,blades,["animated_armor","animated_armor","homunculus"]],
};
// Save the largest threat for the finale. A patrol can be passed by
// persuasion and never receives the finale's reinforcement requirement.
const patrolRosters=Object.fromEntries(Object.entries(closeQuartersRosters).map(([level,bySize])=>[
  level,Object.fromEntries(Object.entries(bySize).map(([size,keys])=>[size,keys.slice(-Math.max(2,keys.length-1))]))
]));
// Two swords twice in succession left four-hero tables short of healing.
patrolRosters[2][4]=["homunculus","homunculus","homunculus"];

function definition(entry:typeof PREPARED_ADVENTURES[number],input:Brief):Definition {
  if(!("storyId" in entry)) return library[entry.id];
  const {setting,tone}=CHRISTMAS_STORIES.find(t=>t.id===entry.storyId)!;
  return {...buildOneOff({title:entry.title,setting,tone,hours:input.oneOffHours ?? entry.hours,
    alternate:input.alternatePuzzles,story:stories[entry.storyId],finalRoster:finaleRosters,patrolRoster:patrolRosters}),
    settings:star.settings,moods:star.moods};
}

export const flavorSchema=z.object({
  setting:z.number().int().nonnegative().nullable(),
  mood:z.number().int().nonnegative().nullable(),
}).strict();
type ChooseFlavor=(prompt:string)=>Promise<z.infer<typeof flavorSchema>>;

export async function loadAdventure(input:Brief,choose?:ChooseFlavor) {
  const id=input.preparedAdventure!;
  const entry=PREPARED_ADVENTURES.find(a=>a.id===id)!;
  const {scenario:source,rosters,settings,moods}=definition(entry,input);
  // Parsing produces a fresh tree. A table may never mutate the library.
  const scenario=ScenarioSchema.parse(source);
  if (scenario.title!==entry.title) throw new Error("Prepared adventure title differs from its catalog entry.");
  const {min,max}=input.partyRange;
  for (const [index,e] of scenario.blueprint.encounters.entries()) {
    if (e.kind!=="combat") continue;
    const variants=rosters[index]?.[input.levelRange.min];
    const roster=(players:number)=>{
      const keys=variants?.[players];
      if (!keys?.length) throw new Error(`Missing prepared roster for encounter ${index}, ${players} players.`);
      return [...keys];
    };
    e.monsterKeys=roster(min);
    e.prep.partyVariants=Array.from({length:max-min},(_,i)=>({players:min+i+1,monsterKeys:roster(min+i+1)}));
    if("storyId" in entry && input.levelRange.min===3 && scenario.blueprint.mainStory.climax?.encounterIndex===index) {
      const options=Array.from({length:max-min+1},(_,i)=>min+i).flatMap(players=>
        (reserves[players] ?? []).map(monsterKeys=>({players,monsterKeys})));
      if(options.length) e.prep.reserveRosters=options;
    }
  }
  if (input.flavor && choose) {
    // The model sees only public labels. No returned prose enters a save.
    const prompt=JSON.stringify({preference:input.flavor,settings:settings.map(s=>s.label),moods:moods.map(m=>m.label)});
    const selection=await choose(prompt).then(value=>flavorSchema.parse(value)).catch(()=>undefined);
    const setting=selection?.setting!=null && settings[selection.setting];
    const mood=selection?.mood!=null && moods[selection.mood];
    if (setting) {
      scenario.setting+=` ${setting.label}.`;
      scenario.worldIntroduction+=`\n\n${setting.detail}`;
    }
    if (mood) {
      scenario.tone=`${mood.label}. ${scenario.tone}`;
      scenario.openingScene=`${mood.line}\n\n${scenario.openingScene}`;
    }
  }
  return ScenarioSchema.parse(scenario);
}
