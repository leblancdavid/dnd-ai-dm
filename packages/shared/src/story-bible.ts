import {z} from "zod";

// Private authoring data, never a source of witnessed player knowledge.
const id=z.string().trim().regex(/^[a-z][a-z0-9-]{0,47}$/);
const line=z.string().trim().min(1).max(600);
const refs=z.array(id).max(16);
// Snapshots record changes of custody and condition against the causal
// timeline. Locations and holders are entity references, not prose aliases.
export const WorldHistorySchema=z.object({
  objects:z.array(z.object({entity:id,owner:id,place:id,condition:line,
    changes:z.array(z.object({event:id,holder:id,place:id,condition:line})).max(16)})).max(40),
  witnesses:z.array(z.object({person:id,observed:refs,believes:line,absentAction:line})).max(40),
  alternatives:z.array(z.object({source:id,kind:z.enum(["ordinary","magic","inaction"]),
    approach:line,effect:line,limit:line})).min(3).max(16),
});
export const StoryBibleSchema=z.object({
  premise:line, time:line, place:line, hook:id,
  rules:z.array(z.object({id,rule:line})).min(1).max(16),
  entities:z.array(z.object({
    id,kind:z.enum(["person","place","object","threat"]),name:line,
    origin:line,purpose:line,limits:line,relations:refs,
    knowledge:line, // State the source and limits of testimony, or observable properties.
  })).min(2).max(40),
  timeline:z.array(z.object({
    id,when:line,event:line,why:line,causes:refs,involves:refs,evidence:line,
  })).min(3).max(36),
  story:z.string().trim().min(60).max(8000),withoutHeroes:line,world:WorldHistorySchema.optional(),
  resolutions:z.array(z.object({id,outcome:line,cost:line,requires:refs,unresolved:refs.optional()})).min(1).max(8),
});
export type StoryBible=z.infer<typeof StoryBibleSchema>;
export const DiscoveryPlanSchema=z.object({
  deductions:z.array(z.object({beat:id,purpose:line,whyNow:line,bypass:line})).max(4).optional(),
  beats:z.array(z.object({
    id,source:id,requires:refs,essential:z.boolean(),
    reveal:line,opportunity:line,alternative:line,
  })).min(2).max(36),
});
export type DiscoveryPlan=z.infer<typeof DiscoveryPlanSchema>;
export const NarrativeIssueSchema=z.object({
  subject:line,question:line,repair:line,
  category:z.enum(["cause","continuity","motive","alternative","pacing","payoff","knowledge"]),
});
export const StoryQualitySchema=z.object({
  emotion:line,voice:line,curiosity:line,pacing:line,agency:line,payoff:line,originality:line,
});
export const NarrativeReportSchema=z.object({
  version:z.literal(1),bible:StoryBibleSchema,discoveries:DiscoveryPlanSchema,
  revisions:z.array(z.object({stage:z.enum(["story","discoveries","playback"]),
    issues:z.array(NarrativeIssueSchema).max(64)})).max(24),
  bindings:z.array(z.object({beat:id,passage:line})).max(128),
  readings:z.array(z.object({route:line,understanding:line,nextAction:line})).max(24),
  quality:StoryQualitySchema.optional(),
});
export type NarrativeReport=z.infer<typeof NarrativeReportSchema>;
