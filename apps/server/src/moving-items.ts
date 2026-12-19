import type { CampaignPlan } from "@dnd/shared";

type Area=CampaignPlan["areas"][number];
type Supply=NonNullable<Area["movingItems"]>;
type Request=
  | {kind:"catch";verb:string;target:string;purpose:string}
  | {kind:"follow";inspection:string}
  | {kind:"observe";source:boolean}
  | {kind:"source"};

const normalize=(s:string)=>s.trim().replace(/[.!]$/,"").replace(/’/g,"'").toLowerCase();

/** A shortened retry can settle a deadline only when the same hero
 * demonstrably beat it. Never credit a different target or a second task. */
export function caughtBeforeDeadline(items:Supply,actor:string,prior:string,attempt:string,evidence:string) {
  const target=`the nearest ${items.plural}`;
  if(normalize(attempt)!==`catch ${target}`) return false;
  const deadline=normalize(prior).match(/^(?:grab|catch) (.+) before they slide into the ([\p{L} -]+)$/u);
  const result=normalize(evidence.split(/(?<=[.!])\s+/)[0]);
  const prefix=`${normalize(actor)} catches ${target} before they reach the `;
  if(!deadline || deadline[1]!==target || !result.startsWith(prefix)) return false;
  const hazard=result.slice(prefix.length);
  return /^[\p{L}-]+$/u.test(hazard) && ` ${deadline[2]}`.endsWith(` ${hazard}`) &&
    !/\b(?:and|then|or|unless|if|without|with)\b/.test(deadline[2]) &&
    items.hazard?.toLowerCase()===deadline[2];
}

// Bind the entire object first. An explicit purpose can narrow an observation
// but must never discard a condition, a second operation or a request for aid.
export function movingRequest(items:Supply,location:string,input:string):Request|undefined {
  const {singular,plural,direction,source}=items;
  const text=normalize(input);
  const group=[plural,`${plural} sliding ${direction}`,`${direction}-moving ${plural}`,
    `${direction}-sliding ${plural}`,`sliding ${plural}`,`sliding ${plural} ${direction}`];
  const single=[singular,`${direction}-sliding ${singular}`,`${direction}-moving ${singular}`,
    `sliding ${singular}`,`${singular} from the stack sliding ${direction}`]
    .map(label=>`${/^[aeiou]/i.test(label)?"an":"a"} ${label}`).concat(group.map(s=>`one of the ${s}`));
  const topics=items.topics?.map(normalize).filter(s=>/^[\p{L} '-]+$/u.test(s) &&
    !/\b(?:and|or|if|then|unless|without|before|after)\b/i.test(s)) ?? [];
  const purposes=[""," for clues"," for a cause or clue"," for what is moving them",
    ...topics.flatMap(topic=>[` for a clue to ${topic}`,` for a visible connection to ${topic}`,
      ` for a source of ${topic}`,` to investigate ${topic}`])];
  const catchOne=text.match(/^catch and (open|inspect|examine) (.+)$/);
  if(catchOne) {
    for(const target of single) {
      const purpose=catchOne[2].slice(target.length);
      if(catchOne[2].startsWith(target) && purposes.includes(purpose))
        return {kind:"catch",verb:catchOne[1],target,purpose};
    }
    return;
  }
  const follow=text.match(/^follow the (.+)$/);
  if(follow) {
    for(const label of group) {
      if(!follow[1].startsWith(label)) continue;
      const tail=follow[1].slice(label.length);
      if([""," and inspect their destination"," and inspect where they lead",` through ${normalize(location)}`].includes(tail))
        return {kind:"follow",inspection:tail.endsWith("lead")?"where they lead":"their destination"};
      if(source && [" to their source",` to their source in ${normalize(location)}`].includes(tail)) return {kind:"source"};
    }
    return;
  }
  const inspect=text.match(/^(?:inspect|examine|study) the (.+)$/);
  if(inspect) for(const label of [...group,`nearest ${singular} sliding ${direction}`]) {
    if(!inspect[1].startsWith(label)) continue;
    const tail=inspect[1].slice(label.length);
    if(purposes.includes(tail)) return {kind:"observe",source:false};
    if(source && /^ for their source and any (?:visible )?clues$/.test(tail)) return {kind:"observe",source:true};
  }
}
