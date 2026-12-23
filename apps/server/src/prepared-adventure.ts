import { PREPARED_ADVENTURES, ScenarioSchema, NewCampaignSchema, type Campaign, type CampaignPlan, type Scenario } from "@dnd/shared";
import { z } from "zod";
import glass from "./adventures/remembered-glass";
import star, { closeQuartersRosters } from "./adventures/christmas-star";
import { CHRISTMAS_STORIES } from "@dnd/shared/campaign-templates";
import { christmasTheme, stories } from "./adventures/christmas-stories";
import { closingScenes, shortClosings } from "./adventures/closing-scenes";
import {sceneSite} from "./adventures/scene-sites";
import {includePreparedDetails} from "./adventures/opening-leads";
import { buildOneOff, savedArrangement, type AdventureStory, type AdventureTheme } from "./one-off-framework";

type Brief=z.output<typeof NewCampaignSchema>;
type Definition={
  scenario:unknown;
  rosters:Record<number,Record<number,Record<number,string[]>>>;
  settings:{label:string;detail:string}[];
  moods:{label:string;line:string}[];
};
export type AdventureTemplate={
  title:string;setting:string;tone:string;story:AdventureStory;theme:AdventureTheme;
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
// Three visible constructs throughout. A seventh hero otherwise faces the
// same opposition as six. Eight already use the heavier roster by default.
const pressure=[
  {players:6,preferredFor:"challenging",monsterKeys:["animated_armor","animated_armor","homunculus"]},
  {players:7,preferredFor:"standard",monsterKeys:["animated_armor","animated_armor","homunculus"]},
  {players:7,preferredFor:"challenging",monsterKeys:heavier},
] as const;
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
  return {...templateDefinition({title:entry.title,setting,tone,story:stories[entry.storyId],theme:christmasTheme},input),
    settings:star.settings,moods:star.moods};
}

function templateDefinition(template:AdventureTemplate,input:Brief){
  if(input.length!=="one-off" || !input.oneOffHours || input.levelRange.min!==input.levelRange.max)
    throw new Error("Choose a one-off duration and a single party level.");
  return buildOneOff({...template,hours:input.oneOffHours,alternate:input.alternatePuzzles,
    finalRoster:finaleRosters,patrolRoster:patrolRosters});
}

/** Compile an unpublished draft with the same roster and parsing checks as
 * the library. Call prepareAdventure next for route and interaction checks. */
export function compileTemplate(template:AdventureTemplate,hours:NonNullable<Brief["oneOffHours"]>,level:number,alternate=false){
  const brief=NewCampaignSchema.parse({setting:template.setting,tone:template.tone,oneOffHours:hours,
    levelRange:{min:level,max:level},partyRange:{min:2,max:8},storyLanguage:"children"});
  const source=templateDefinition(template,alternate?{...brief,alternatePuzzles:true}:brief);
  return {brief,scenario:instantiate(source,brief,true)};
}

export const flavorSchema=z.object({
  setting:z.number().int().nonnegative().nullable(),
  mood:z.number().int().nonnegative().nullable(),
}).strict();
type ChooseFlavor=(prompt:string)=>Promise<z.infer<typeof flavorSchema>>;

export function preparedSource(plan:CampaignPlan) {
  if(plan.length!=="one-off" || !plan.partyRange || !plan.levelRange || !plan.oneOffHours) return;
  if(plan.prepared) {
    const entry=PREPARED_ADVENTURES.find(e=>e.id===plan.prepared!.id);
    return entry && {entry,alternate:plan.prepared.alternatePuzzles};
  }
  // Before IDs were stored, titles alone couldn't distinguish a generated
  // campaign from the library. Require the authored route, cast and conflict.
  for(const entry of PREPARED_ADVENTURES) {
    if("storyId" in entry) {
      const story=stories[entry.storyId];
      if(plan.openingAreaId!=="start" || plan.areas[0]?.name!==story.places[0] ||
        plan.areas.at(-1)?.name!==story.places[2] || plan.npcs[0]?.name!==story.witness[0] ||
        plan.npcs[1]?.name!==story.keeper[0]) continue;
      const alternate=savedArrangement(plan,story);
      if(alternate!==undefined && plan.mainStory.conflict===story.truth) return {entry,alternate};
    } else {
      const source=library[entry.id].scenario.blueprint;
      if(plan.environment===source.environment && plan.openingAreaId===source.openingAreaId &&
        plan.npcs[0]?.name===source.npcs[0]?.name) return {entry,alternate:false};
    }
  }
}

// Keep longer dialogue on the server. A catalog ID alone cannot establish
// that an imported plan still has the same choice and consequences.
export function preparedClosingScene(plan:CampaignPlan,route:number,concise=false) {
  const entry=preparedSource(plan)?.entry;
  const objective=plan.mainStory.climax?.routes?.[route]?.objective;
  if(!entry || !objective) return;
  if("storyId" in entry) {
    const story=stories[entry.storyId];
    if(route===2 && story.handoffChoice && story.keepsake && !concise) {
      const {choice:[id,price,result,after],command,scene}=story.handoffChoice;
      const chosen=plan.mainStory.climax?.routes?.[route];
      if(chosen?.requiresHandoff===story.keepsake.item && chosen.consequence===price &&
          objective.condition===`lever-${id}` && objective.commands[0]===command &&
          objective.result===result && objective.aftermath===after && plan.mainStory.conflict===story.truth &&
          plan.npcs[0]?.name===story.witness[0] && plan.npcs[1]?.name===story.keeper[0]) return scene;
    }
    if(route!==0 && route!==1) return;
    const [lever,price,result,aftermath]=story.choices[route];
    if(plan.mainStory.climax?.routes?.[route]?.consequence===price &&
        objective.condition===`lever-${lever}` && objective.result===result && objective.aftermath===aftermath &&
        plan.mainStory.conflict===story.truth && plan.npcs[0]?.name===story.witness[0] && plan.npcs[1]?.name===story.keeper[0])
      return (concise ? shortClosings : closingScenes)[entry.storyId]?.[route];
  } else {
    if(concise || (route!==0 && route!==1)) return;
    const source=library[entry.id].scenario.blueprint;
    const {objective:expected,consequence}=source.mainStory.climax.routes[route];
    if(plan.mainStory.climax?.routes?.[route]?.consequence===consequence &&
        objective.condition===expected.condition && objective.result===expected.result &&
        objective.aftermath===expected.aftermath && plan.mainStory.conflict===source.mainStory.conflict &&
        source.npcs.every((n,i)=>plan.npcs[i]?.name===n.name)) return closingScenes[entry.id][route];
  }
}

// Saved editions may predate the public description of the screen.
export function puzzleContext(plan:CampaignPlan,index:number) {
  const puzzle=plan.preparation?.puzzles[index];
  if(!puzzle || puzzle.context || plan.preparation?.puzzles.at(-1)!==puzzle) return puzzle?.context;
  const source=preparedSource(plan);
  if(!source || !("storyId" in source.entry)) return;
  const story=stories[source.entry.storyId];
  if(savedArrangement(plan,story)!==undefined) return story.screen;
}

export function edition(input:Brief,scenario:Scenario) {
  const entry=PREPARED_ADVENTURES.find(e=>e.id===input.preparedAdventure);
  if(!entry) return;
  const short="storyId" in entry ? stories[entry.storyId].shortWorld :
    entry.id==="christmas-star" ? "In Sugarpine, toys wake on Christmas Eve. A star on the tower gathers a spark from every lamp to guide the last sleigh through the snow." :
      "On market morning in Reedcross, barges bring sand to the glassmakers and take finished glass downriver. The guild courtyard overlooks the quay.";
  const settings="storyId" in entry ? star.settings : library[entry.id].settings;
  const setting=settings.find(s=>scenario.worldIntroduction.endsWith(s.detail));
  const text="storyId" in entry && stories[entry.storyId].conversationCoda;
  return {id:entry.id,...(input.alternatePuzzles && {alternatePuzzles:input.alternatePuzzles}),
    ...(text && {conversationCoda:{npc:0,factId:"follow-up",text}}),
    shortWorld:setting ? `${short} ${setting.detail}` : short};
}

function baseAdventure(input:Brief) {
  const id=input.preparedAdventure!;
  const entry=PREPARED_ADVENTURES.find(a=>a.id===id)!;
  const source=definition(entry,input);
  const scenario=instantiate(source,input,"storyId" in entry);
  const b=scenario.blueprint;
  const areas=b.areas.filter(a=>a.id!=="patrol");
  const offset="storyId" in entry ? stories[entry.storyId].explorationOffset??0 : entry.id==="christmas-star"?4:3;
  b.nearby=areas.map(({id,name},i)=>{
    // Rotate difficulty, never scenery.
    const room=sceneSite(id,name,(i+areas.length-offset%areas.length)%areas.length+1);
    if(!room) throw Error(`Missing local exploration for ${name}`);
    if("storyId" in entry && id==="station-0"){
      room.details.push(...stories[entry.storyId].sideDetails.map(([subject,finding])=>({subject,finding})));
    }
    return room;
  });
  includePreparedDetails(id,b);
  if (scenario.title!==entry.title) throw new Error("Prepared adventure title differs from its catalog entry.");
  return {scenario,settings:source.settings,moods:source.moods};
}

function instantiate({scenario:source,rosters}:Pick<Definition,"scenario"|"rosters">,input:Brief,flexible:boolean){
  // Parsing produces a fresh tree. A table may never mutate the library.
  const scenario=ScenarioSchema.parse(source);
  // IDs are scoped to an area of the saved edition. Resolve legacy references
  // once while compiling, never by fuzzy matching the player's words.
  for(const area of scenario.blueprint.areas) {
    const entries=area.observations ?? [];
    entries.forEach((o,i)=>{o.factId??=`observation-${i}`;});
    for(const o of entries) {
      if(o.requiresFact) {
        const source=entries.find(other=>other.factId===o.requiresFact);
        if(!source) throw Error(`Missing fact ${area.id}/${o.requiresFact}`);
        o.requires=source.finding;
      } else if(o.requires) {
        const candidates=entries.filter(other=>other.finding===o.requires);
        if(candidates.length===1) o.requiresFact=candidates[0].factId;
      }
    }
  }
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
    if(flexible && e.prep.mission) e.prep.mission.rosterLevel=input.levelRange.min;
    e.prep.partyVariants=Array.from({length:max-min},(_,i)=>({players:min+i+1,monsterKeys:roster(min+i+1)}));
    if(flexible && input.levelRange.min===3 && scenario.blueprint.mainStory.climax?.encounterIndex===index) {
      const options=Array.from({length:max-min+1},(_,i)=>min+i).flatMap(players=>
        (reserves[players] ?? []).map(monsterKeys=>({players,monsterKeys:[...monsterKeys]})));
      if(options.length) e.prep.reserveRosters=[...options,...pressure.filter(p=>p.players>=min && p.players<=max)
        .map(p=>({...p,monsterKeys:[...p.monsterKeys]}))];
    }
  }
  return scenario;
}

// Reuse the selected flavor, never the original free-form prompt or a new
// provider call. Validation runs again before the saved story is cleared.
export function refreshAdventure(plan:CampaignPlan,campaign:Campaign) {
  const source=preparedSource(plan);
  if(!source) return;
  const {entry,alternate}=source;
  const brief=NewCampaignSchema.safeParse({preparedAdventure:entry.id,alternatePuzzles:alternate || undefined,
    partyRange:plan.partyRange,levelRange:plan.levelRange,oneOffHours:plan.oneOffHours,storyLanguage:entry.language});
  if(!brief.success) return;
  const {scenario,settings,moods}=baseAdventure(brief.data);
  const setting=settings.find(s=>campaign.setting.endsWith(` ${s.label}.`));
  const mood=moods.find(m=>campaign.tone.startsWith(`${m.label}. `));
  if(setting) scenario.worldIntroduction+=`\n\n${setting.detail}`;
  if(mood) scenario.openingScene=`${mood.line}\n\n${scenario.openingScene}`;
  return {input:brief.data,scenario:ScenarioSchema.parse(scenario)};
}

export async function loadAdventure(input:Brief,choose?:ChooseFlavor) {
  const {scenario,settings,moods}=baseAdventure(input);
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
