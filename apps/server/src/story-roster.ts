import { encounterMonsters, plannedPartySize, type CampaignPlan } from "@dnd/shared";

const numbers=["zero","one","two","three","four","five","six","seven","eight"];

// Saved plans can describe several table sizes in one paragraph. Select
// explicit variant clauses only; never treat a count of foes as a party size.
export function rosterText(text:string,size:number) {
  const clauses=text.split(/(?<=[.!?;])\s+/);
  let previous=false;
  const selected:string[]=[];
  for (const line of clauses) {
    const prefix=line.match(/^(?:(?:for|against|with) (?:a )?|(?:at|in) (?:a |the )?)(one|two|three|four|five|six|seven|eight|[1-8])([ -](?:heroes|players|hero table|hero version|player table|player version))?(?=,| )/i);
    const marked:boolean=!!prefix && (!!prefix[2] || previous && prefix[0].length===line.indexOf(","));
    previous=marked;
    if (marked && prefix && (Number(prefix[1]) || numbers.indexOf(prefix[1].toLowerCase()))!==size) {
      if (selected.at(-1)?.endsWith(";")) selected[selected.length-1]=selected.at(-1)!.slice(0,-1)+".";
      continue;
    }
    selected.push(line);
  }
  return selected.join(" ").replace(/;$/,".");
}

export function rosterView(plan:CampaignPlan,index:number,partySize:number) {
  const encounter=plan.encounters[index];
  const size=plan.partyRange ? plannedPartySize(plan.partyRange,partySize) : partySize;
  const monsterKeys=encounterMonsters(encounter,size);
  const climax=plan.mainStory.climax;
  const opposition=climax?.encounterIndex===index ? climax.requiredBattle?.opposition : undefined;
  const select=(text:string)=>plan.length==="one-off" && encounter.prep?.partyVariants?.length
    ? rosterText(text,size) : text;
  return {size,monsterKeys,opponentCount:monsterKeys.length,setup:select(encounter.setup),
    opposition:opposition && select(opposition)};
}

export function contradictsRoster(warning:string,count:number) {
  const prose=warning.replace(/“[^”]*”|"[^"]*"/g,"");
  return count>1 && /\b(?:stands|faces you|waits|fights|guards the [\p{L} -]+) alone\b|\b(?:a|the) (?:lone|solitary) (?:foe|opponent|defender|guard)\b/iu.test(prose) ||
    count===1 && /\b(?:both (?:foes|opponents|defenders|guards)|two (?:foes|opponents|defenders|guards) (?:stand|block|wait|guard))\b/i.test(prose);
}
