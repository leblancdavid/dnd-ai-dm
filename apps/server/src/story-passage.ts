import type { CampaignPlan, SkillCheckRound } from "@dnd/shared";
import { command } from "./story-intent";

// Resolve one directed edge from the authored route, independent of which
// puzzles have since been solved or which way the party entered the area.
export function encounterExit(plan: CampaignPlan, encounter: number) {
  const route = plan.oneOffRoute ?? [];
  const from = plan.encounters[encounter]?.areaId;
  const at = route.findIndex(b => b.kind === "combat" && b.index === encounter);
  if (at < 0 || !from) return;
  for (const beat of route.slice(at + 1)) {
    const to = beat.kind === "puzzle" ? plan.preparation?.puzzles[beat.index]?.areaId : plan.encounters[beat.index]?.areaId;
    if (!to || to === from) continue;
    if (plan.routes.some(r => r.from === from && r.to === to || r.from === to && r.to === from))
      return {encounter, from, to};
    return;
  }
}

// Compile only an unconditional alternative. Additional costs, promises,
// target locations and ambiguous guards still require live adjudication.
export function passageTerms(plan: CampaignPlan, encounter: number) {
  if (plan.length !== "one-off" || encounter === plan.mainStory.climax?.encounterIndex) return;
  const edge = encounterExit(plan, encounter);
  if (!edge) return;
  const prepared=plan.encounters[encounter].prep?.passage;
  if (prepared) {
    if (prepared.to!==edge.to || plan.encounters[encounter].kind!=="combat") return;
    return {...edge,defenders:prepared.defenders};
  }
  const alternatives = plan.encounters[encounter].alternatives;
  // A later sentence can qualify an otherwise unconditional offer.
  if (/\b(?:only|if|unless|until|provided|requires?|must|first|payment|pay|toll|promise|before|after)\b/i.test(alternatives)) return;
  const alternative = alternatives.split(/,\s+or\s+|,\s+use\b(?=[^.!;]*,\s+or\s+)|[.!;]/i)[0].trim();
  const match = alternative.match(/^(?:persuade|ask) (?:the )?(\p{L}+s) to (?:open (?:the )?(?:barricade|gate|door|path|way|road)|allow passage|let (?:you|the party) (?:pass|through)|grant passage)$/iu);
  if (match) return {...edge, defenders:match[1].toLowerCase()};
}

type Terms = NonNullable<ReturnType<typeof passageTerms>>;
type Action = SkillCheckRound["actions"][number];

export const passageId = (encounter:number, actionId:string) => `passage:${encounter}:${actionId}`;

// A stated purpose can occur on either the request or the check reason.
// Strip only a subordinate purpose, never conditions or a second act.
function accessGoal(text:string) {
  return text.trim().replace(/[.!]$/,"").replace(/ so (?:you|we|the party) can (?:check on|help|aid|rescue) (?:the )?[\p{L}-]+$/iu,"");
}

// A speaker can explain a precaution before requesting access. The future
// inspection stays inside their speech. It earns no facts or second action.
export function inspectionAppeal(text:string) {
  const match=text.trim().match(/^tell the (\p{L}+s) we will (?:inspect|check|examine|study) the ([\p{L} -]{1,90}) before (?:operating|using|sounding|turning|opening|activating|ringing|starting) (?:it|them|(?:any|the) [\p{L}-]+); ask (?:for passage|them to let us through)[.!]?$/iu);
  if(!match || /\b(?:if|unless|or|then|until|after|before|only|instead|without|not|never|pay|give|offer|promise|trade|attack|threaten|agree|demand|to)\b/i.test(match[2])) return;
  const [target,extra,...other]=match[2].split(/ and /i);
  if(other.length || !/^[\p{L}-]+(?: [\p{L}-]+){0,3}$/u.test(target) ||
      extra!==undefined && !/^(?:its|their|seek the|check the|read the) [\p{L}-]+(?: [\p{L}-]+){0,2}$/iu.test(extra)) return;
  return match[1].toLowerCase();
}

export function purposeAppeal(text:string) {
  // "Let us pass and help repair ..." states why the party wants entry.
  // The grant covers only passage. No repair, promise or NPC aid is implied.
  const request=text.trim().match(/^ask the (\p{L}+s) to let (?:us|the party) pass(?: (?:calmly|safely|carefully|quietly))? (.+?)[.!]?$/iu);
  if(!request) return;
  const purpose=request[2].match(/^(?:and help (?:restore|repair|rebuild|rescue|protect)|to prepare for|without (?:frightening|disturbing|startling|alarming)) the ([\p{L}-]+(?: [\p{L}-]+){0,2})$/iu);
  if(purpose && !/\b(?:and|or|if|then|unless|until|before|after|only|without|pay|give|promise|offer|attack|to|in|at|from|for|with|by|through)\b/i.test(purpose[1]))
    return request[1].toLowerCase();
}

// Acknowledging a risk is speech, not a promise to remove it. Bind a
// qualified role only when the encounter actually introduces that role.
type PassageVersion=7|8|9|13;
export function accessAppeal(text:string,version:PassageVersion=13):{role:string;place?:string;barrier?:string}|undefined {
  const role=purposeAppeal(text);
  if(role) return {role};
  if(version>=9)
    text=text.replace(/^(ask the (?:\p{L}+ )?\p{L}+s to let (?:us|everyone|the party) pass) (?:calmly|quietly|carefully|safely)(?= (?:to|towards?|into|through) )/iu,"$1");
  if(version>=13) {
    // A request for careful passage grants no protection. A stated purpose
    // likewise does not perform the work or commit anyone to it.
    const simple=text.trim().match(/^ask the ((?:\p{L}+ )?\p{L}+s) to let (?:us|everyone|the party) pass (?:calmly|quietly|carefully|safely)[.!]?$/iu);
    if(simple) return {role:simple[1].toLowerCase()};
    const help=text.trim().match(/^ask the ((?:\p{L}+ )?\p{L}+s) to let (?:us|the party) pass(?: to (?:the )?([\p{L} -]+?))? so we can help (?:restore|repair|rebuild|rescue|protect) the ([\p{L}-]+(?: [\p{L}-]+){0,2})[.!]?$/iu);
    if(help && !/\b(?:and|or|then|only|if|unless|until|before|after|without|pay|promise|offer|give|attack|to|through|with|for|at|in|from|by)\b/i.test(help[3]))
      return {role:help[1].toLowerCase(),place:help[2]?.toLowerCase()};
  }
  if(version>=8) {
    const extra=extendedAppeal(text);
    if(extra) return extra;
    if (/\bpass (?:safely |carefully )?to [\p{L} -]+ for free[.!]?$/iu.test(text))
      text=text.replace(/ for free[.!]?$/i,"");
  }
  return standardAppeal(text);
}

function extendedAppeal(text:string) {
  // The immediate destination is separate from the subject of a future
  // investigation. Neither an inspection nor a discovery is recorded.
  const search=text.trim().match(/^ask the ((?:\p{L}+ )?\p{L}+s) to let (?:us|the party) pass(?: (?:into|to) (?:the )?([\p{L} -]+?))? to investigate the ([\p{L}-]+(?: [\p{L}-]+){0,2})(?: (?:beneath|under) the ([\p{L}-]+(?: [\p{L}-]+){0,2}))?[.!]?$/iu);
  if(search && !/\b(?:and|or|if|then|unless|until|after|before|only|without|pay|give|promise|offer|attack|to|in|at|from|for|with|by|through|into)\b/i.test(`${search[3]} ${search[4] ?? ""}`))
    return {role:search[1].toLowerCase(),place:search[2]?.toLowerCase()};
  const clear=text.trim().match(/^ask the (\p{L}+s) to clear the (?:roped-off )?exit (?:for the party|so the party can pass(?: safely)?(?: before the (?:storm|deadline|tide))?)[.!]?$/iu);
  if(clear) return {role:clear[1].toLowerCase(),barrier:"exit"};
}

function standardAppeal(text:string) {
  // A declared search is the purpose of entry, not a second action or
  // evidence that the party found anything. Keep named exits intact.
  const purpose=text.match(/ through the (?:gate|door|exit|barricade|passage)( to (?:find|investigate|locate) the [\p{L}-]+(?: [\p{L}-]+){0,3}(?: for the [\p{L}-]+)?)[.!]?$/iu);
  if(purpose && !/\b(?:if|and|or|then|only|unless|until|instead|without|before|after|pay|promise|give|offer|attack|will|not|never|through|into|towards?|at|in|from|to)\b/i.test(purpose[1].slice(4)))
    text=text.slice(0,text.lastIndexOf(purpose[1]));
  const permission=text.trim().match(/^ask the ((?:\p{L}+ )?\p{L}+s) for permission to pass to (?:the )?([\p{L} -]+)(?:, explaining that we are investigating (?:the )?([\p{L}-]+(?: [\p{L}-]+){0,3}))?[.!]?$/iu);
  if(permission && !/\b(?:and|or|then|if|unless|until|only|instead|without|before|after|pay|promise|offer|attack|give|will|not|never|to)\b/i.test(permission[3] ?? ""))
    return {role:permission[1].toLowerCase(),place:permission[2].toLowerCase()};
  // "Opened" describes the barrier. The request still earns only a
  // concession; it cannot settle a device or move the party through it.
  const through=text.trim().match(/^ask the ((?:\p{L}+ )?\p{L}+s) to let (?:us|everyone|the party) (?:pass (?:safely |carefully )?)?through the (?:open(?:ed)? )?(gate|door|exit|barricade|passage)(?: (?:to|towards?) (?:the )?([\p{L} -]+))?[.!]?$/iu);
  if(through) return {role:through[1].toLowerCase(),barrier:through[2].toLowerCase(),place:through[3]?.toLowerCase()};
  const directed=text.trim().match(/^ask the ((?:\p{L}+ )?\p{L}+s) (?:to let (?:us|everyone|the party) pass(?: safely| carefully)?|for (?:safe )?passage) (?:to|towards?) (?:the )?([\p{L} -]+)[.!]?$/iu);
  if(directed) return {role:directed[1].toLowerCase(),place:directed[2].toLowerCase()};
  const m=text.trim().match(/^ask the ((?:\p{L}+ )?\p{L}+s) for passage(?: to (?:the )?([\p{L} -]+))?, acknowledging their concern about ([\p{L} -]{1,80})[.!]?$/iu);
  if(!m || /\b(?:and|or|then|if|unless|until|only|instead|without|before|after|pay|promise|offer|attack|give|will|not|never|to)\b/i.test(m[3])) return;
  return {role:m[1].toLowerCase(),place:m[2]?.toLowerCase()};
}

export function preparedRequest(plan:CampaignPlan,terms:Terms,text:string) {
  const encounter=plan.encounters[terms.encounter];
  if(!encounter.prep?.passage) return false;
  const destination=plan.areas.find(a=>a.id===terms.to);
  return !!destination && matchesPreparedRequest(text,terms.defenders,destination.name,encounter.setup,13,
    plan.areas.find(a=>a.id===terms.from)?.description);
}

export function matchesPreparedRequest(text:string,defenders:string,destination:string,setup:string,version:PassageVersion=13,area="") {
  if(inspectionAppeal(text)===defenders) return true;
  if(version>=8 && /\broped-off exit\b/i.test(text) && !/\broped-off exit\b/i.test(`${setup} ${area}`)) return false;
  const request=accessAppeal(text,version);
  if(!request || request.role.split(" ").at(-1)!==defenders ||
      request.place && request.place!==destination.toLowerCase().replace(/^the /,"")) return false;
  if(request.barrier && !new RegExp(`\\b${request.barrier}\\b`,"iu").test(setup)) return false;
  return request.role===defenders || new RegExp(`\\b${request.role}\\b`,"iu").test(setup);
}

// The warning supports a single request for access. Keep the recipient and
// barrier together from check selection through verification of the grant.
export function warningAppeal(text:string,destination?:string) {
  const urgent=text.trim().match(/^tell the (\p{L}+s) (the (?:[\p{L}-]+ )?(?:warning|signal|alarm) has been sent) and demand immediate passage to the (\p{L}+)[.!]?$/iu);
  if (urgent && destination && command(destination).split(" ").includes(urgent[3].toLowerCase()) &&
      !/\b(?:if|unless|not|only|or|and)\b/i.test(urgent[2]))
    return {defenders:urgent[1].toLowerCase(),warning:urgent[2],barrier:undefined};
  // A purpose is not an instruction to complete the inspection too.
  text=text.replace(/( and ask them to let us through) to confirm the [\p{L}-]+ are (?:closing|leaving|evacuating|safe|ready)[.!]?$/iu,"$1");
  const passage=accessGoal(text).match(/^tell (?:the )?(\p{L}+s) ((?:the )?(?:[\p{L}-]+ ){0,4}(?:warning|alarm|signal|bell) (?:has sounded|has rung|sounded|rang|has reached the \p{L}+)) and (?:demand passage|(?:urgently )?(?:ask|urge) them to let (?:the party|us) (?:pass|through))(?: immediately| to (?:check on|help|aid|rescue) (?:the )?\p{L}+)?$/iu);
  if (passage && !/\b(?:if|unless|until|only|instead|or|then|after|before|will|would|promise|pay|give|never|not|without)\b/i.test(text) && !/\band\b/i.test(passage[2]))
    return {defenders:passage[1].toLowerCase(),warning:passage[2],barrier:undefined};
  const match=text.trim().match(/^tell (?:the )?(\p{L}+s) ((?:the )?(?:[\p{L}-]+ ){0,4}(?:warning|alarm|signal|bell) (?:has sounded|has rung|sounded|rang)) and (?:ask them to|demand they) (?:open|clear) (?:the )?(road|path|way|barricade|cart|wagon|gate)(?: immediately| so (?:we|the party) can (?:secure|reach|inspect) the (?:gate|controls|entrance))?[.!]?$/iu);
  if (!match || /\b(?:if|unless|until|only|instead|or|and|then|after|before|will|would|promise|pay|give|never|not|without)\b/i.test(match[2])) return;
  return {defenders:match[1].toLowerCase(),warning:match[2],barrier:match[3].toLowerCase()};
}

// A destination in an appeal must identify this exit, never another route.
// The purpose of passage is not a second action by the speaker.
export function passageRequest(text:string) {
  if (/[?;"“”,]|[.!]\s*\S|\b(?:if|unless|not|only|then|or|before|after|until|instead|without)\b/i.test(text)) return;
  // The subject of the appeal is not an additional undertaking or payment.
  const spoken=text.trim().match(/^speak to the (\p{L}+) about the ((?:[\p{L}-]+ ){0,2}[\p{L}-]+) and request passage to the (\p{L}+)[.!]?$/iu);
  if (spoken && !/\b(?:and|pay|promise|offer|give|trade|threaten|agree)\b/i.test(spoken[2]))
    return {role:spoken[1].toLowerCase(),place:spoken[3].toLowerCase()};
  const request=command(text).match(/^(?:ask|persuade) (\p{L}+?)s? to let (?:us|party) (?:pass|through) to (investigate )?(\p{L}+)( so (?:they|we) can investigate(?: (?!and )\p{L}+){1,3})?( and (?:help|rescue) (?:stranded )?(?:crew|crews|workers|families))?$/u);
  if (!request || request[5] && !request[2] && !request[4]) return;
  return {role:request[1],place:request[3]};
}

export function directedAppeal(text:string,destination:string) {
  const request=passageRequest(text);
  if (request && command(destination).split(" ").includes(request.place)) return request.role;
}

// A reason for asking isn't a condition on the grant. Preserve only the
// request in the receipt: the party's argument is not proof of its premise.
export function openingRequest(text:string) {
  if (/\b(?:and|or|then|if|unless|until|only|pay|promise|before|after|instead|without)\b/i.test(text)) return;
  return text.trim().match(/^(?:ask|persuade) (?:the )?(\p{L}+s) to open (?:the )?(?:road|way|path|barricade), (?:since|because) (?:they|we) (?:have |had )?(?:not |never )?(?:seen|heard) (?:the )?(?:\p{L}+ ){0,2}\p{L}+[.!]?$/iu)?.[1].toLowerCase();
}

// A supporting appeal is speech only. Never include payment, movement,
// threats, a second task or a conditional offer in this local decision.
function appeal(text: string, defenders: string, refusal=false,destination?:string) {
  const request = text.trim().replace(/[.!]$/, "");
  if (openingRequest(text)===defenders) return `asks the ${defenders} for passage`;
  if (inspectionAppeal(text)===defenders) return `asks the ${defenders} for passage`;
  if (/\b(?:if|unless|until|only|instead|or|then|after|before|will|would|promise|pay|give|never|not|without)\b/i.test(request)) return;
  const direct = request.match(/^(ask|persuade) (?:the )?(\p{L}+) (?:for passage|to let (?:the party|us) (?:pass|through))$/iu);
  if (direct && direct[2].toLowerCase() === defenders)
    return direct[1].toLowerCase() === "ask" ? `asks the ${defenders} for passage` : `appeals to the ${defenders} for passage`;
  const access=warningAppeal(request,destination);
  if (access?.defenders===defenders) return `tells the ${defenders} ${access.warning} and asks for passage`;
  if (destination && directedAppeal(text,destination)===defenders.slice(0,-1)) return `asks the ${defenders} for passage`;
  // A named destination cannot authorize a grant on an inferred edge.
  // A refusal leaves every exit unchanged.
  const demand=refusal && request.match(/^tell (?:the )?(\p{L}+) (?:the )?(?:[\p{L}’'-]+ ){0,4}(?:warning|alarm|signal|bell) (?:has sounded|has rung|sounded|rang) and (?:ask for|demand) passage to (?:the )?(\p{L}+)$/iu);
  if (demand && demand[1].toLowerCase()===defenders)
    return `asks the ${defenders} for passage to the ${demand[2]}`;
}

// Bind at roll time while the actual check reason is available. A later
// narration or an unrelated Persuasion success cannot create this binding.
export function passageCheckId(plan: CampaignPlan, area: string, action: Action, reason: string,dc?:number) {
  if (!action.actionId || plan.length !== "one-off") return;
  const terms=passageTarget(plan,area,action.text,reason);
  if (!terms) return;
  if(preparedRequest(plan,terms,action.text) && plan.encounters[terms.encounter].prep?.passage?.dc!==dc) return;
  const id=passageId(terms.encounter,action.actionId);
  if (id.length<=80) return id;
}

export function passageTarget(plan:CampaignPlan,area:string,text:string,reason:string) {
  const goal = command(accessGoal(reason)).match(/^(?:persuade|convince|ask) (\p{L}+) to (?:let (?:you|us|party) (?:pass|through)|allow passage|(?:open|clear) (?:road|gate|path|way|barricade))(?: after (?:reporting )?(?:[\p{L}-]+ ){0,3}(?:warning|alarm|signal|bell))?$/u);
  const directed=command(reason).match(/^(?:persuade|convince|ask) (?:(\p{L}+) )?(\p{L}+?)s? to let (?:party|us|you) (?:pass|through) to (\p{L}+)$/u);
  if ((!goal && !directed) || /[?;"“”]|[.!]\s*\S/.test(reason)) return;
  const options = plan.encounters.flatMap((e,i) => {
    const terms = e.areaId === area && passageTerms(plan,i);
    if (!terms) return [];
    if(inspectionAppeal(text) || accessAppeal(text))
      return goal?.[1]===terms.defenders && preparedRequest(plan,terms,text) ? [terms] : [];
    const destination=plan.areas.find(a=>a.id===terms.to);
    // A generic check can accompany a more specific request. Validate
    // the player's destination against the same edge used at resolution.
    if (goal) return terms.defenders === goal[1] && appeal(text,terms.defenders,true,destination?.name) ? [terms] : [];
    if (!directed || !destination || directed[1] && !plan.areas.some(a=>a.id===area && command(a.name).split(" ").includes(directed[1]))) return [];
    return `${directed[2]}s`===terms.defenders && passageRequest(text)?.place===directed[3] &&
      directedAppeal(text,destination.name)===directed[2] ? [terms] : [];
  });
  if (options.length===1) return options[0];
}

export function passageConcession(defenders:string) {
  return `The ${defenders} agree to let the party through.`;
}

export function passageDecision(terms: Terms, round: SkillCheckRound, actors: string[], witnesses: string[],destination?:string,plan?:CampaignPlan) {
  const {actions,results} = round;
  const rolls=new Map(results.map(r=>[r.playerId,r]));
  const winners=results.filter(r=>r.success);
  const refused=!winners.length;
  const bound=actions.length>0 && actions.every(a=>a.operation?.kind==="passage" && a.suggestionIndex!==undefined &&
    a.operation.encounter===terms.encounter && a.operation.from===terms.from && a.operation.to===terms.to &&
    a.operation.defenders===terms.defenders && a.plannedCheck?.skill==="persuasion");
  const prepared=plan && actions.every(a=>preparedRequest(plan,terms,a.text));
  if (!round.party && !((bound || prepared) && actions.length===1) || !actions.length || round.followers?.length ||
      rolls.size!==results.length || winners.length>1 && !bound && !prepared ||
      (refused || results.length>1) && results.length!==actions.length ||
      results.some(r=>r.skill!=="persuasion" || typeof r.success!=="boolean" ||
        !actions.some(a=>a.playerId===r.playerId && a.actionId && r.challengeId===passageId(terms.encounter,a.actionId))) ||
      new Set(actions.map(a=>a.playerId)).size !== actions.length || new Set(actions.map(a=>a.actionId)).size !== actions.length) return;
  const grantingAction=actions.findIndex(a=>rolls.get(a.playerId)?.success);
  const outcomes = [];
  for (const [action, entry] of actions.entries()) {
    const roll=rolls.get(entry.playerId);
    const attempt = plan && preparedRequest(plan,terms,entry.text) ? `asks the ${terms.defenders} for passage` :
      appeal(entry.text, terms.defenders,refused,destination);
    if (!entry.actionId || !actors[action] || !witnesses.includes(entry.playerId) || !attempt ||
        entry.plannedCheck && (!roll || entry.plannedCheck.skill !== "persuasion")) return;
    const response = !roll ? "hear the request" : refused ? "refuse passage" : `refuse ${actors[action]}’s appeal`;
    // One receipt grants the exit. Other successful appeals get their
    // own acknowledgement without granting the same permission again.
    const support=roll?.success && action!==grantingAction;
    const reply=support ? `The ${terms.defenders} nod in agreement.` :
      roll?.success ? passageConcession(terms.defenders) : `The ${terms.defenders} ${response}.`;
    const quote = `${actors[action]} ${attempt}. ${reply}`;
    if (quote.length > 400) return;
    outcomes.push({action,quote,status:!roll ? "resolved" as const : roll.success ? "success" as const : "failure" as const});
  }
  // Keep action indices stable but narrate the grant last, so an individual's
  // failed attempt cannot revoke permission obtained by a companion.
  if(bound && actions.length>1 && actions.every(a=>a.text===`Ask the ${terms.defenders} for passage`) &&
      new Set(actors).size===actions.length && results.length===actions.length) {
    const paragraphs:string[]=[];
    for(const status of ["failure","success"] as const) {
      const group=outcomes.filter(o=>o.status===status);
      if(!group.length) continue;
      if(group.length===1) { paragraphs.push(group[0].quote); continue; }
      const together=group.map(o=>o.action);
      const speakers=new Intl.ListFormat("en").format(together.map(i=>actors[i]));
      const reply=status==="success" ? passageConcession(terms.defenders) :
        `The ${terms.defenders} refuse ${refused?"passage":"their appeal"}.`;
      const quote=`${speakers} ask the ${terms.defenders} for passage. ${reply}`;
      if(quote.length>400) return;
      for(const o of group) Object.assign(o,{quote,together});
      paragraphs.push(quote);
    }
    return {outcomes,refused,text:paragraphs.join("\n\n")};
  }
  const grant=outcomes[grantingAction];
  const spoken=[...outcomes].sort((a,b)=>Number(a===grant)-Number(b===grant));
  return {outcomes, refused, text:spoken.map(o=>o.quote).join("\n\n")};
}
