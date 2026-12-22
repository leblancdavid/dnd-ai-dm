import type { Character, SkillCheckRound } from "@dnd/shared";
import { isDeepStrictEqual } from "node:util";
import type { StoryUpdate } from "./story-memory";
import { characterNarrationName, storyNarration } from "./story-narration";

type Actions = SkillCheckRound["actions"];
type Results = SkillCheckRound["results"];
const list = new Intl.ListFormat("en");

// Never break a tie by response order. Older saves may lack numeric totals.
export function firstObservers(indices:number[],actions:Actions,results:Results) {
  const scores=indices.flatMap(i=>{
    const roll=results.find(r=>r.playerId===actions[i].playerId && r.success);
    return roll?.total===undefined ? [] : [{i,total:roll.total}];
  });
  if(scores.length!==indices.length) return [];
  const best=Math.max(...scores.map(r=>r.total));
  return scores.filter(r=>r.total===best).map(r=>r.i);
}

export function discoveryCredit(indices:number[],round:Pick<SkillCheckRound,"actions"|"results">,names:string[]) {
  const leaders=firstObservers(indices,round.actions,round.results).map(i=>names[i]);
  if(!leaders.length || leaders.length===indices.length) return "";
  return `${list.format(leaders)} ${leaders.length===1?"spots":"spot"} it first. `;
}

// Only group the same public observation in one round. A common skill,
// object, or verb alone says nothing about shared intent or vantage point.
export function matchingObservations(actions: Actions) {
  const groups: number[][] = [];
  actions.forEach((action, i) => {
    const { text, plannedCheck: check } = action;
    if (action.operation || !/^(?:I )?(?:inspect|study|examine|investigate|search|read|check|look (?:closely )?at) [\p{L}\p{M} ’'-]+[.!]?$/iu.test(text) ||
        /\b(?:my|mine|your|own|if|unless|then|after|before|and|or|without|instead)\b/i.test(text)) return;
    const group = groups.find(([first]) => {
      const other = actions[first];
      return other.text === text && isDeepStrictEqual(other.plannedCheck, check);
    });
    if (group) group.push(i);
    else groups.push([i]);
  });
  return groups.filter(group => group.length > 1 &&
    new Set(group.map(i => actions[i].playerId)).size === group.length);
}

export function sharedCheck(round: SkillCheckRound, party: Character[], playerId: string,
  check: NonNullable<Actions[number]["plannedCheck"]>, label: string) {
  if (!round.party) return;
  const passage=round.actions.every(a=>a.operation?.kind==="passage" && a.text===round.actions[0].text &&
    isDeepStrictEqual(a.operation,round.actions[0].operation) && isDeepStrictEqual(a.plannedCheck,check));
  const group = passage && round.actions.length>1 ? round.actions.map((_,i)=>i) : matchingObservations(round.actions).find(indices =>
    indices.some(i => round.actions[i].playerId === playerId));
  if (!group) return;
  const actions = group.map(i => round.actions[i]);
  const planned = actions[0].plannedCheck;
  if (!planned || !isDeepStrictEqual(planned, check) ||
      actions.some(a => a.suggestionIndex === undefined || round.results.some(r=>r.playerId===a.playerId))) return;
  const rollers = actions.flatMap(a => {
    const hero = party.find(h => h.playerId === a.playerId);
    return hero && hero.hp > 0 && !hero.supplies?.contactMadness
      ? [{characterId:hero.id, playerId:a.playerId, name:characterNarrationName(hero, party)}] : [];
  });
  if (rollers.length !== actions.length) return;
  const names = rollers.map(r=>r.name);
  if (new Set(names).size !== names.length) return;
  const target = actions[0].text.replace(/^(?:I )?(?:look (?:closely )?at|\w+) /i, "")
    .replace(/[.!]$/, "").replace(/^the (?:fine )?details of /i, "");
  const others = rollers.filter(r=>r.playerId !== playerId).map(({playerId,characterId})=>({playerId,characterId}));
  const announcement=passage
    ? `${list.format(names)} ask ${target}. ${others.length === 1 ? "Both of you" : "All of you"}, roll for ${label}.`
    : `${list.format(names)}, roll for ${label} to examine ${target}.`;
  return {others,announcement};
}

export function sharedFindings(actions: Actions, results: Results) {
  return matchingObservations(actions).flatMap(group => {
    const buckets = new Map<string, number[]>();
    for (const i of group) {
      const action = actions[i];
      const rolls = results.filter(r => r.playerId === action.playerId);
      const [roll] = rolls;
      if (rolls.length > 1 || (!roll && action.plannedCheck) ||
          (roll && (!roll.skill || roll.success === undefined))) continue;
      const key = JSON.stringify([roll?.skill, roll?.challengeId, roll?.success]);
      const indices = buckets.get(key) ?? [];
      indices.push(i);
      buckets.set(key, indices);
    }
    return [...buckets.values()].filter(indices => indices.length > 1);
  });
}

const plural: Record<string, string> = {
  studies:"study", examines:"examine", inspects:"inspect", investigates:"investigate", searches:"search",
  checks:"check", reads:"read", looks:"look", finds:"find", notices:"notice", sees:"see", spots:"spot",
  discovers:"discover", hears:"hear", detects:"detect", observes:"observe", cannot:"cannot",
};

// Propose a joint receipt only for identical, standalone actor-led results.
// The caller must validate the rewritten prose and every citation together.
export function combineFindings(text: string, update: StoryUpdate, round: SkillCheckRound, party: Character[]) {
  if (!round.party || !update.outcomes || update.puzzle || update.groupTravel) return;
  const paragraphs = text.split("\n\n");
  const outcomes = update.outcomes.map(o => ({...o}));
  let fact = update.fact;
  let changed = false;
  for (const indices of sharedFindings(round.actions, round.results)) {
    const members = indices.flatMap(i => {
      const entry = outcomes.find(o => o.action === i);
      const hero = party.find(h => h.playerId === round.actions[i].playerId);
      if (!entry || !hero || entry.together || !["success","resolved","failure"].includes(entry.status)) return [];
      const paragraph = paragraphs.indexOf(entry.quote);
      if (paragraph < 0 || paragraph !== paragraphs.lastIndexOf(entry.quote)) return [];
      const name = characterNarrationName(hero, party);
      const prefix = [hero.name, name].find(n => entry.quote.startsWith(`${n} `));
      if (!prefix) return [];
      return [{entry, paragraph, name, body:entry.quote.slice(prefix.length + 1)}];
    });
    if (members.length !== indices.length || new Set(members.map(m=>m.name)).size !== members.length) continue;
    const {body, entry} = members[0];
    if (members.some(m => m.body !== body || m.entry.status !== entry.status) ||
        /[.!?]\s|["“”]|\b(?:his|her|him|hers|himself|herself|alone|each other)\b/i.test(body)) continue;
    const verb = body.split(" ",1)[0];
    if (!Object.hasOwn(plural,verb)) continue;
    const predicate = (plural[verb] + body.slice(verb.length)).replace(
      / and (finds|notices|sees|spots|discovers|hears|detects|observes)\b/, (_, v:string) => ` and ${plural[v]}`);
    const names=round.actions.map(a=>party.find(h=>h.playerId===a.playerId)).map(h=>h?characterNarrationName(h,party):"");
    const credit=discoveryCredit(indices,round,names).trimEnd();
    const quote = `${list.format(members.map(m => m.name))} ${predicate}${credit ? ` ${credit}` : ""}`;
    if (quote.length > 400) continue;
    const first = Math.min(...members.map(m=>m.paragraph));
    for (const member of members) {
      if (fact === member.entry.quote) fact = quote;
      member.entry.quote = quote;
      member.entry.together = indices;
      paragraphs[member.paragraph] = member.paragraph === first ? quote : "";
    }
    changed = true;
  }
  if (changed) return {text:paragraphs.filter(Boolean).join("\n\n"), update:{...update, outcomes, fact}};
}

// Use only published evidence, never a check reason, die summary or private
// plan. The recorder expands the discoverer to the seats in that scene.
export function shareDiscoveries(text: string, update: StoryUpdate, round: SkillCheckRound,
  party: Character[], witnesses: string[], moving: boolean, record: (fact: string, ids: string[]) => void) {
  const spoken = storyNarration(text).join(" ");
  const seen = new Set(update.knowledge?.map(note => note.fact));
  const share = (quote: string, ids: string[]) => {
    const fact = storyNarration(quote).join(" ");
    if (!ids.length || !fact || fact.length > 400 || seen.has(fact) || !spoken.includes(fact)) return;
    seen.add(fact);
    record(fact, ids);
  };
  const present = party.filter(h => h.playerId && witnesses.includes(h.playerId));
  // During a split only the individual action identifies the destination
  // group. A scene-wide fact has no safe audience at that boundary.
  if (!moving && update.fact) share(update.fact, present.map(h => h.id));
  for (const outcome of update.outcomes ?? []) {
    const action = round.actions[outcome.action];
    if (!action || !["resolved","success","failure"].includes(outcome.status)) continue;
    const inspection = /^(?:I )?(?:inspect|study|examine|investigate|search|read|check|look|listen|ask|compare)\b/i.test(action.text);
    const rolled = round.results.some(r=>r.playerId === action.playerId && r.success !== undefined);
    if (!inspection && !rolled) continue;
    // Keep an explicit clue when it already covers this paragraph. Avoid
    // filling the discovery history with plain setbacks or physical rolls.
    if (!moving && update.fact && outcome.quote.includes(update.fact)) continue;
    if ((!inspection || outcome.status === "failure" || /^(?:I )?ask /i.test(action.text)) &&
        !/\b(?:finds?|discovers?|notices?|spots?|sees?|hears?|learns?|reveals?|recognizes?|identifies|confirms?|says?|explains?|admits?)\b/i.test(outcome.quote)) continue;
    const hero = present.find(h => h.playerId === action.playerId);
    if (hero) share(outcome.quote, [hero.id]);
  }
}
