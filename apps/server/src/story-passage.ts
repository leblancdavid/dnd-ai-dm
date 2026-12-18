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
  const alternatives = plan.encounters[encounter].alternatives;
  // A later sentence can qualify an otherwise unconditional offer.
  if (/\b(?:only|if|unless|until|provided|requires?|must|first|payment|pay|toll|promise|before|after)\b/i.test(alternatives)) return;
  const alternative = alternatives.split(/,\s+or\s+|[.!;]/i)[0].trim();
  const match = alternative.match(/^(?:persuade|ask) (?:the )?(\p{L}+s) to (?:open (?:the )?(?:barricade|gate|door|path|way|road)|allow passage|let (?:you|the party) (?:pass|through)|grant passage)$/iu);
  if (match) return {...edge, defenders:match[1].toLowerCase()};
}

type Terms = NonNullable<ReturnType<typeof passageTerms>>;
type Action = SkillCheckRound["actions"][number];

export const passageId = (encounter:number, actionId:string) => `passage:${encounter}:${actionId}`;

// The warning supports a single request for access. Keep the recipient and
// barrier together from check selection through verification of the grant.
export function warningAppeal(text:string) {
  const match=text.trim().match(/^tell (?:the )?(\p{L}+s) ((?:the )?(?:[\p{L}-]+ ){0,4}(?:warning|alarm|signal|bell) (?:has sounded|has rung|sounded|rang)) and (?:ask them to|demand they) (?:open|clear) (?:the )?(road|path|way|barricade|cart|wagon|gate)(?: immediately| so (?:we|the party) can (?:secure|reach|inspect) the (?:gate|controls|entrance))?[.!]?$/iu);
  if (!match || /\b(?:if|unless|until|only|instead|or|and|then|after|before|will|would|promise|pay|give|never|not|without)\b/i.test(match[2])) return;
  return {defenders:match[1].toLowerCase(),warning:match[2],barrier:match[3].toLowerCase()};
}

// A supporting appeal is speech only. Never include payment, movement,
// threats, a second task or a conditional offer in this local decision.
function appeal(text: string, defenders: string, refusal=false) {
  const request = text.trim().replace(/[.!]$/, "");
  if (/\b(?:if|unless|until|only|instead|or|then|after|before|will|would|promise|pay|give|never|not|without)\b/i.test(request)) return;
  const direct = request.match(/^(ask|persuade) (?:the )?(\p{L}+) (?:for passage|to let (?:the party|us) (?:pass|through))$/iu);
  if (direct && direct[2].toLowerCase() === defenders)
    return direct[1].toLowerCase() === "ask" ? `asks the ${defenders} for passage` : `appeals to the ${defenders} for passage`;
  const access=warningAppeal(request);
  if (access?.defenders===defenders) return `tells the ${defenders} ${access.warning} and asks for passage`;
  // A named destination cannot authorize a grant on an inferred edge.
  // A refusal leaves every exit unchanged.
  const demand=refusal && request.match(/^tell (?:the )?(\p{L}+) (?:the )?(?:[\p{L}’'-]+ ){0,4}(?:warning|alarm|signal|bell) (?:has sounded|has rung|sounded|rang) and (?:ask for|demand) passage to (?:the )?(\p{L}+)$/iu);
  if (demand && demand[1].toLowerCase()===defenders)
    return `asks the ${defenders} for passage to the ${demand[2]}`;
  const warning = request.match(/^tell (?:the )?(\p{L}+) ((?:the )?(?:[\p{L}-]+ ){0,4}(?:warning|alarm|signal|bell) (?:has sounded|has rung|sounded|rang|has reached the \p{L}+)) and (?:urgently )?(?:ask|urge) them to let (?:the party|us) (?:pass|through)(?: immediately| to (?:check on|help|aid|rescue) (?:the )?\p{L}+)?$/iu);
  if (warning && warning[1].toLowerCase() === defenders && !/\band\b/i.test(warning[2]))
    return `tells the ${defenders} ${warning[2]} and asks for passage`;
}

// Bind at roll time while the actual check reason is available. A later
// narration or an unrelated Persuasion success cannot create this binding.
export function passageCheckId(plan: CampaignPlan, area: string, action: Action, reason: string) {
  if (!action.actionId || plan.length !== "one-off") return;
  const goal = command(reason).match(/^(?:persuade|convince|ask) (\p{L}+) to (?:let (?:you|us|party) (?:pass|through)|allow passage|(?:open|clear) (?:road|gate|path|way|barricade))(?: after (?:reporting )?(?:[\p{L}-]+ ){0,3}(?:warning|alarm|signal|bell))?$/u);
  if (!goal || /[?;"“”]|[.!]\s*\S/.test(reason)) return;
  const options = plan.encounters.flatMap((e,i) => {
    const terms = e.areaId === area && passageTerms(plan,i);
    return terms && terms.defenders === goal[1] && appeal(action.text,terms.defenders,true) ? [terms] : [];
  });
  if (options.length !== 1) return;
  const id = passageId(options[0].encounter,action.actionId);
  if (id.length <= 80) return id;
}

export function passageDecision(terms: Terms, round: SkillCheckRound, actors: string[], witnesses: string[]) {
  const {actions,results} = round;
  const rolls=new Map(results.map(r=>[r.playerId,r]));
  const winners=results.filter(r=>r.success);
  const refused=!winners.length;
  if (!round.party || !actions.length || round.followers?.length ||
      rolls.size!==results.length || winners.length>1 ||
      (refused || results.length>1) && results.length!==actions.length ||
      results.some(r=>r.skill!=="persuasion" || typeof r.success!=="boolean" ||
        !actions.some(a=>a.playerId===r.playerId && a.actionId && r.challengeId===passageId(terms.encounter,a.actionId))) ||
      new Set(actions.map(a=>a.playerId)).size !== actions.length || new Set(actions.map(a=>a.actionId)).size !== actions.length) return;
  const outcomes = [];
  for (const [action, entry] of actions.entries()) {
    const roll=rolls.get(entry.playerId);
    const attempt = appeal(entry.text, terms.defenders,refused);
    if (!entry.actionId || !actors[action] || !witnesses.includes(entry.playerId) || !attempt ||
        entry.plannedCheck && (!roll || entry.plannedCheck.skill !== "persuasion")) return;
    const response = !roll ? "hear the request" : roll.success ? "agree to let the party through" :
      refused ? "refuse passage" : `refuse ${actors[action]}’s appeal`;
    const quote = `${actors[action]} ${attempt}. The ${terms.defenders} ${response}.`;
    if (quote.length > 400) return;
    outcomes.push({action,quote,status:!roll ? "resolved" as const : roll.success ? "success" as const : "failure" as const});
  }
  // Keep action indices stable but narrate the grant last, so an individual's
  // failed attempt cannot revoke permission obtained by a companion.
  const spoken=[...outcomes].sort((a,b)=>Number(a.status==="success")-Number(b.status==="success"));
  return {outcomes, refused, text:spoken.map(o=>o.quote).join("\n\n")};
}
