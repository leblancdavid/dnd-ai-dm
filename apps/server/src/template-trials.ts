import { NewCampaignSchema, ONE_OFF_PACING, OneOffHoursSchema } from "@dnd/shared";
import { CAMPAIGN_TEMPLATE_GROUPS } from "@dnd/shared/campaign-templates";

export function templateTrials(group:string, duration?:number, id?:string) {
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
