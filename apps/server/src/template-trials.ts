import { CampaignPlanSchema, NewCampaignSchema, ONE_OFF_PACING, OneOffHoursSchema, PREPARED_ADVENTURES, ScenarioSchema } from "@dnd/shared";
import { CAMPAIGN_TEMPLATE_GROUPS } from "@dnd/shared/campaign-templates";
import { createHash } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import type { scheduledResults } from "./story-comparison";
import type { storyReport } from "./story-report";

type Cell=ReturnType<typeof templateTrials>[number];
export const templateFlags=["--grade","--playable","--seats","--restart","--intent-audit"];

export function verifyTemplateBrief(cell:Cell,brief:Cell & {revision:string},expected?:string) {
  const {revision,...recorded}=brief;
  if(!isDeepStrictEqual(cell,recorded) || !/^[a-f0-9]{40}$/.test(revision) ||
      expected!==undefined && revision!==expected) throw Error("Template brief or revision mismatch");
  return revision;
}

export function preparationTiming(ms:number[]) {
  if(ms.some(t=>!Number.isSafeInteger(t) || t<0)) throw Error("Invalid preparation timing");
  const sorted=[...ms].sort((a,b)=>a-b);
  const n=sorted.length;
  if(!n) return {n};
  return {n,medianMs:(sorted[Math.floor((n-1)/2)]+sorted[Math.floor(n/2)])/2,
    p90Ms:n>=10 ? sorted[Math.ceil(n*.9)-1] : null,maxMs:sorted[n-1],
    overFiveMinutes:sorted.filter(t=>t>300_000).length,atLeastTenMinutes:sorted.filter(t=>t>=600_000).length};
}

export function verifyTemplateTrial(cell:Cell,brief:Cell & {revision:string},
  frozen:{plan:unknown;scenario:unknown;storyLanguage:string},result:ReturnType<typeof scheduledResults>) {
  verifyTemplateBrief(cell,brief,result.revision ?? undefined);
  const digest=(value:unknown)=>createHash("sha256").update(JSON.stringify(value)).digest("hex");
  const trial=result.rows[0]?.trial;
  if(result.rows.length!==1 || trial.hours!==cell.hours || trial.partySize!==cell.players ||
      trial.level!==cell.input.levelRange.min || trial.storyLanguage!==cell.input.storyLanguage ||
      trial.storyLanguage!==frozen.storyLanguage || trial.inputMode!=="mixed" || trial.composition!=="balanced" ||
      trial.profile!=="cooperative" || trial.seed!=="211" || trial.goal!=="open" || trial.difficulty!=="standard" ||
      trial.decisionLimit!==100 || !isDeepStrictEqual(trial.flags,templateFlags) ||
      trial.planHash!==digest(CampaignPlanSchema.parse(frozen.plan)) ||
      trial.scenarioHash!==digest(ScenarioSchema.parse(frozen.scenario))) throw Error("Template schedule or frozen plan mismatch");
}

// Verify the requested catalog entry and arrangement independently of
// the archived schedule. Both variants have the same public title.
export async function verifyReadyScenario(cell:Cell,scenario:unknown) {
  if(!cell.input.preparedAdventure) return;
  const {loadAdventure}=await import("./prepared-adventure");
  if(!isDeepStrictEqual(await loadAdventure(cell.input),ScenarioSchema.parse(scenario)))
    throw Error("Prepared story or arrangement differs from the scheduled catalog entry");
}

export function templateTrials(group:string, duration?:number, id?:string) {
  if(group==="Ready" || group==="ReadyAlternate") {
    const flexible=PREPARED_ADVENTURES.filter(a=>"supportedHours" in a);
    const cells=flexible.flatMap((entry,i)=>{
      if(id && entry.id!==id) return [];
      const players=6+i%3;
      return entry.supportedHours.filter(h=>duration===undefined || h===duration).map(hours=>({
        id:entry.id,hours,players,input:NewCampaignSchema.parse({
          preparedAdventure:entry.id,...(group==="ReadyAlternate" && {alternatePuzzles:true}),
          oneOffHours:hours,storyLanguage:entry.language,playerExperience:"beginner",
          partyRange:{min:players,max:players},levelRange:{min:3,max:3},
        }),
      }));
    });
    if(!cells.length) throw Error("Unknown flexible adventure or duration");
    return cells;
  }
  const catalog=CAMPAIGN_TEMPLATE_GROUPS.find(g=>g.name===group)?.templates;
  const templates=catalog?.filter(t=>!id || t.id===id);
  if(!templates?.length) throw new Error("Unknown template group or ID");
  const hours=duration===undefined ? Object.keys(ONE_OFF_PACING).map(Number) : [duration];
  return hours.flatMap(value=>{
    const oneOffHours=OneOffHoursSchema.parse(value);
    return templates.map(template=>{
      const {id,setting,tone,premise}=template;
      // Keep the same party for a given template when comparing durations.
      const index=catalog!.indexOf(template);
      const input=NewCampaignSchema.parse({setting,tone,premise,oneOffHours,storyLanguage:"children",
        playerExperience:"beginner",partyRange:{min:6,max:8},levelRange:{min:3,max:3}});
      return {id,hours:oneOffHours,players:6+index%3,input};
    });
  });
}

// A catalog sweep is a narrower test than the broad simulation suite.
// Keep every scheduled preparation in the denominator, including missing logs.
export function catalogChecks(scheduled:number,report:ReturnType<typeof storyReport>) {
  const {metrics:m,checks}=report;
  return {
    complete:scheduled>0 && m.matrixRuns===scheduled && m.adventures===scheduled &&
      m.revisions===1 && !m.incomplete && !m.missingSnapshots &&
      !m.missingSummaries && !m.missingReviews && !m.missingListeners && !m.incompleteAudits &&
      !m.independent.unclear && !m.independent.unknownSuggestions && !m.badSources,
    verifiedTraces:scheduled>0 && m.adventures===scheduled && !m.missingEvidence,
    clean:scheduled>0 && m.cleanEndings/scheduled>=.95,
    intentions:(m.independent.correctAndValidRate ?? 0)>=.98,
    suggestions:(m.independent.executableRate ?? 0)>=.99,
    consistency:checks.consistency,quality:checks.quality,puzzles:checks.puzzles,
  };
}
