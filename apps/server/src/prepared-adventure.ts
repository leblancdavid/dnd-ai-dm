import { PREPARED_ADVENTURES, ScenarioSchema, type NewCampaignSchema } from "@dnd/shared";
import { z } from "zod";
import glass from "./adventures/remembered-glass";
import star from "./adventures/christmas-star";

type Brief=z.output<typeof NewCampaignSchema>;
type Definition={
  scenario:unknown;
  rosters:Record<number,Record<number,Record<number,string[]>>>;
  settings:{label:string;detail:string}[];
  moods:{label:string;line:string}[];
};
const library:Record<NonNullable<Brief["preparedAdventure"]>,Definition>={
  "remembered-glass":glass,"christmas-star":star,
};

export const flavorSchema=z.object({
  setting:z.number().int().nonnegative().nullable(),
  mood:z.number().int().nonnegative().nullable(),
}).strict();
type ChooseFlavor=(prompt:string)=>Promise<z.infer<typeof flavorSchema>>;

export async function loadAdventure(input:Brief,choose?:ChooseFlavor) {
  const id=input.preparedAdventure!;
  const entry=PREPARED_ADVENTURES.find(a=>a.id===id)!;
  const {scenario:source,rosters,settings,moods}=library[id];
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
