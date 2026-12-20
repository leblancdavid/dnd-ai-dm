import type { CampaignPlan, NarrativeMemory } from "@dnd/shared";

type Area=CampaignPlan["areas"][number];
type Supply=NonNullable<Area["movingItems"]>;
type Request=
  | {kind:"catch";verb?:string;target:string;purpose:string}
  | {kind:"follow";inspection?:string;motion?:boolean;trail?:boolean;visual?:boolean}
  | {kind:"observe";source?:boolean;destination?:boolean;contents?:boolean;motion?:boolean}
  | {kind:"source"};

const normalize=(s:string)=>s.trim().replace(/[.!]$/,"").replace(/’/g,"'").toLowerCase();

// The moving supply is already sliding. Preserve the exact helper, action
// and deadline when comparing the submission with an authored command.
export function helpCommand(items:Supply|undefined,text:string) {
  const line=normalize(text);
  if(!items || !/^ask [\p{L} ’'-]+ to stop the /u.test(line)) return line;
  const request=line.replace(` to stop the sliding ${items.plural} before they reach `,
    ` to stop the ${items.plural} before they reach `);
  const hazard=items.hazard && normalize(items.hazard);
  if(hazard && request.endsWith(` to stop the ${items.plural} before they reach the ${hazard}`))
    return request.slice(0,-hazard.length)+hazard.split(" ").at(-1);
  return request;
}

// A plural interception needs the plan's group check. Never treat a
// successful individual roll as evidence for the whole moving supply.
export function groupInspection(area:Area|undefined,text:string) {
  const items=area?.movingItems;
  if(!items) return;
  const {direction,plural}=items;
  const pursuit=normalize(text).match(/^catch the (.+) and (inspect|examine) (?:them for )?what is pulling them (.+)$/);
  if(pursuit && items.motion && [plural,`sliding ${plural}`].includes(pursuit[1]) && pursuit[3]===direction)
    return {task:`Catch the ${plural}`,target:`the ${pursuit[1]}`,verb:pursuit[2],motion:items.motion};
  const match=normalize(text).match(/^catch and (inspect|examine) the (.+)$/);
  if(match && [plural,`${plural} sliding ${direction}`,`${direction}-sliding ${plural}`,`sliding ${plural}`].includes(match[2]))
    return {task:`Catch the ${plural}`,target:`the ${match[2]}`,verb:match[1]};
}

// The adjudicator and custody writer must agree on the entire result,
// including whether the hero actually opened the object.
export function caughtItemQuote(items:Supply,hero:string,request:Extract<Request,{kind:"catch"}>) {
  const {verb,target,purpose}=request;
  const subject=verb==="open" ? target.replace(/^an? /,"the ") : `the ${items.singular}`;
  const caught=target.startsWith("the ") ? target : `one ${items.singular}`;
  const finish=verb ? `. ${hero} ${verb}s ${subject}${purpose}. ${verb==="open"?items.inside:items.outside}` : `${purpose}.`;
  return `${hero} catches ${caught}${finish}`;
}

// An exact coordinated sentence can share its actor and plural object.
// No inference about the rest of the supply or its ownership follows.
export function pulledClear(items:Supply,hero:string,intent:string,quote:string) {
  if(!items.hazard) return false;
  const hazard=normalize(items.hazard);
  const hazards=[hazard,hazard.split(" ").at(-1)!];
  const target=`the nearest ${items.plural}`;
  return hazards.some(h=>normalize(intent)===`catch ${target} and pull them clear of the ${h}` &&
    [h,hazard].some(label=>normalize(quote)===`${normalize(hero)} catches ${target} and pulls them clear of the ${label}`));
}

// Public information requests leave the first physical opportunity open.
// Do not extend that permission to favors, mixed operations or prior rolls.
export function openingQuestionsOnly(area:Area,memory:NarrativeMemory,submitted:Set<string|undefined>,audience:string[]) {
  const prior=memory.actions?.filter(a=>!submitted.has(a.actionId)) ?? [];
  if(!prior.length) return true;
  if(memory.world?.length || memory.developments?.length || memory.commitments?.length ||
      memory.scenes.some(s=>s.location!==area.name || s.danger) ||
      memory.relationships?.some(r=>r.facet!=="disclosed")) return false;
  return prior.every(a=>a.location===area.name && a.status==="resolved" && a.evidence && !a.steps?.length &&
    !a.check && !a.conflict && audience.includes(a.playerId) && a.witnesses?.length===audience.length &&
    audience.every(id=>a.witnesses!.includes(id)) &&
    /^ask [\p{L} ’'-]+? (?:what|where|how|why|whether|about) [\p{L} ’'-]+[.?!]?$/iu.test(a.intent.trim()) &&
    !/\band (?!what |where |how |why |whether |about |the )/i.test(a.intent) &&
    !/\b(?:then|while|before|after|catch|grab|take|open|stop|move|give|hand|help|bring|hold|carry|save|rescue|leave|travel)\b/i.test(a.intent));
}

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
  const group=[plural,`${plural} sliding ${direction}`,`${direction} ${plural}`,`${direction}-moving ${plural}`,
    `${direction}-sliding ${plural}`,`sliding ${plural}`,`sliding ${plural} ${direction}`];
  const single=[singular,`${direction}-sliding ${singular}`,`${direction}-moving ${singular}`,
    `sliding ${singular}`,`${singular} from the stack sliding ${direction}`]
    .map(label=>`${/^[aeiou]/i.test(label)?"an":"a"} ${label}`).concat(group.map(s=>`one of the ${s}`),`the nearest sliding ${singular}`);
  const topics=items.topics?.map(normalize).filter(s=>/^[\p{L} '-]+$/u.test(s) &&
    !/\b(?:and|or|if|then|unless|without|before|after)\b/i.test(s)) ?? [];
  const purposes=[""," for clues"," for a clue"," for a cause or clue"," for what is moving them",
    ...topics.flatMap(topic=>{
      const noun=topic.match(/^where the (\p{L}+) went$/u)?.[1];
      if(!noun) return [];
      const forms=topics.includes(`the missing ${noun}s`) ? [topic,`where the ${noun}s went`] : [topic];
      return forms.flatMap(t=>[` for clues to ${t}`,` for a clue to ${t}`]);
    }),
    ...topics.flatMap(topic=>[` for a clue to ${topic}`,` for a visible connection to ${topic}`,
       ` for a source of ${topic}`,` for the cause of ${topic}`,` to investigate ${topic}`])];
  const catchOne=text.match(/^catch and (open|inspect|examine) (.+)$/);
  if(catchOne) {
    for(const target of single) {
      const purpose=catchOne[2].slice(target.length);
      if(catchOne[2].startsWith(target) && purposes.includes(purpose))
        return {kind:"catch",verb:catchOne[1],target,purpose};
    }
    return;
  }
  if(text.startsWith("catch ")) {
    const target=text.slice(6);
    const followed=target.match(/^(.+?) and (inspect|examine) it(.*)$/);
    if(followed && single.includes(followed[1]) && purposes.includes(followed[3]))
      return {kind:"catch",target:followed[1],verb:followed[2],purpose:followed[3]};
    if(single.includes(target) || target===`the ${singular} sliding toward ${normalize(items.destination)}`)
      return {kind:"catch",target,purpose:""};
    const deadline=target.match(/^(.+?) before it lands in the ([\p{L} -]+)$/u);
    if(deadline && single.includes(deadline[1]) && items.hazard &&
        [normalize(items.hazard),normalize(items.hazard).split(" ").at(-1)].includes(deadline[2]))
      return {kind:"catch",target:deadline[1],purpose:` before it lands in the ${items.hazard}`};
    return;
  }
  const follow=text.match(/^follow the (.+)$/);
  if(follow) {
    // A qualifier for the current room never authorizes a journey.
    const here=normalize(location);
    const local=["across","through","in"].map(prep=>` ${prep} ${here}`).find(s=>follow[1].endsWith(s));
    const route=local ? follow[1].slice(0,-local.length) : follow[1];
    const trail=route.match(/^(.+?) trail of (.+?)(?: and (?:inspect|examine) (where it leads)| towards? (.+))?$/);
    // A guessed destination is not an exit. Report where the trail
    // actually goes, and only recognize authored subjects of inquiry.
    if(trail && trail[1]===direction && group.includes(trail[2]) && (!trail[4] || topics.includes(trail[4])))
      return {kind:"follow",trail:true,inspection:trail[3]};
    for(const label of group) {
      if(!route.startsWith(label)) continue;
      const suffix=route.slice(label.length);
      const visual=/^ with my eyes\b/.test(suffix);
      const tail=suffix.replace(/^ with my eyes\b/,"");
      if(!tail) return {kind:"follow",visual};
      if(visual && tail===" to identify where they lead") return {kind:"follow",visual,inspection:"where they lead"};
      const inspect=tail.match(/^ and (?:inspect|examine) (their (?:destination|path|route)|where they lead)$/);
      if(inspect) return {kind:"follow",visual,inspection:inspect[1]};
      if(visual) continue;
      if(/^ and (?:inspect|examine) them$/.test(tail)) return {kind:"follow",inspection:"them"};
      if(/^ and (?:inspect|examine) them for (?:a clue|clues)$/.test(tail))
        return {kind:"follow",inspection:"them for clues",motion:!!items.motion};
      const motion=tail.match(/^ and (?:inspect|examine) (what is (?:moving|pulling|pushing) them)$/);
      if(motion && items.motion) return {kind:"follow",inspection:motion[1],motion:true};
      if(source && tail===" to their source") return {kind:"source"};
    }
    return;
  }
  const inspect=text.match(/^(?:inspect|examine|study) the (.+)$/);
  if(inspect) for(const label of [...group,`nearest ${singular} sliding ${direction}`,`nearest ${direction}-moving ${singular}`,`nearest ${direction}-sliding ${singular}`]) {
    if(!inspect[1].startsWith(label)) continue;
    const tail=inspect[1].slice(label.length);
    if(/^ for (?:a clue|clues) (?:to|about) (?:their movement|what is (?:moving|pulling|pushing) (?:it|them))$/.test(tail) && items.motion)
      return {kind:"observe",motion:true};
    if(purposes.includes(tail)) return {kind:"observe",motion:!!tail && !!items.motion};
    if(items.motion && /^ for their destination and what is (?:moving|pulling|pushing) them$/.test(tail))
      return {kind:"observe",destination:true,motion:true};
    const route=tail.match(/^ for their (source|destination)( and (?:any )?(?:unusual )?contents)?$/);
    if(route && (route[1]!=="source" || source) && (!route[2] || items.concealed))
      return {kind:"observe",source:route[1]==="source",destination:route[1]==="destination",contents:!!route[2]};
    if(/^ for (?:a (?:visible )?clue to their destination|a trail or clue|their destination and any (?:visible )?clues?)$/.test(tail))
      return {kind:"observe",destination:true};
    if(source && /^ for (?:their source and any (?:visible )?(?:clues?|markings)|a visible source or clue)$/.test(tail))
      return {kind:"observe",source:true};
    if(source && items.motion && topics.some(topic=>tail===` for their source and any connection to ${topic}`))
      return {kind:"observe",source:true,motion:true};
    if(items.motion && topics.some(topic=>tail===` for their destination and any clue to ${topic}`))
      return {kind:"observe",destination:true,motion:true};
  }
}
