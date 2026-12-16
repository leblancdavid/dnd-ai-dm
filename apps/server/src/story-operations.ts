import type { CampaignPlan, Character, NarrativeMemory, SkillCheckRound } from "@dnd/shared";
import { characterNarrationName } from "./story-narration";
import { command, interpret, words, thwarted, spokenQuestion } from "./story-intent";

// IDs are derived from immutable plan coordinates, never model-generated names.
// Rebuild the private lookup on load, including for campaigns predating this index.
type Entity = { id: string; area: string; aliases: string[] };
const indexes = new WeakMap<CampaignPlan,Entity[]>();
// Only immutable labels/coordinates participate. Never cache campaign state.
const revisions = new Map<string, Entity[]>();
export function interactions(plan: CampaignPlan) {
  const cached = indexes.get(plan);
  if (cached) return cached;
  const revision = JSON.stringify([plan.areas.map(a => [a.id,a.name,a.observations?.map(o => o.subjects)]),
    plan.npcs.map(n => [n.areaId,n.name]),plan.preparation?.puzzles.map(p => [p.areaId,p.mechanics?.moves?.map(m => m.action)]),
    plan.encounters[plan.mainStory.climax?.encounterIndex ?? -1]?.areaId, plan.mainStory.milestones.at(-1)?.areaId,
    plan.mainStory.climax?.routes?.map(r => r.objective?.commands)]);
  const shared = revisions.get(revision);
  if (shared) {
    indexes.set(plan,shared);
    return shared;
  }
  const result: Entity[] = [];
  function add(id:string, area:string, aliases:string[]) {
    result.push({id,area,aliases:[...new Set(aliases.map(command).filter(Boolean))]});
  }
  for (const area of plan.areas) {
    add(`area:${area.id}`,area.id,[area.name]);
    area.observations?.forEach((o,i) => add(`object:${area.id}:${i}`,area.id,o.subjects));
  }
  plan.npcs.forEach((n,i) => add(`npc:${i}`,n.areaId,[n.name]));
  plan.preparation?.puzzles.forEach((p,i) => p.mechanics?.moves?.forEach((m,j) =>
    add(`control:${i}:${j}`,p.areaId,[m.action])));
  plan.mainStory.climax?.routes?.forEach((r,i) => {
    const area = plan.encounters[plan.mainStory.climax!.encounterIndex]?.areaId ?? plan.mainStory.milestones.at(-1)?.areaId;
    if (r.objective && area) add(`objective:${i}`,area,r.objective.commands);
  });
  indexes.set(plan,result);
  if (revisions.size >= 32) revisions.delete(revisions.keys().next().value!);
  revisions.set(revision,result);
  return result;
}

export function clauses(text:string) {
  const parsed = interpret(text);
  if (spokenQuestion(text) || parsed.condition || parsed.excluded || /[?;"“”]|[.!]\s*\S/.test(text)) return [text];
  // Declining a distraction isn't an additional physical operation.
  if (/^(?:(?:i|we) )?(?:ignore|leave aside|set aside) [^.!?;,]+? and (?:help|assist|aid|inspect|examine|read|ask)\b/i.test(text)) return [text];
  const parts = text.split(/\s+(?:and then|then|and)\s+(?=(?:ask|tell|thank|explain|brace|secure|use|inspect|examine|light|open|close|carry|help|place|set|tie|attach|fit|repair|give|take|pull|move|turn|read|press|check)\b)/i);
  if (parts.every(p => /^(?:promise|ask|tell|thank|explain|greet|offer|say)$/.test(interpret(p).verb))) return [text];
  return parts.length > 6 ? [text] : parts;
}

type Custody = NonNullable<NarrativeMemory["custody"]>[number];
/** A bare label cannot distinguish two prepared objects in the same room,
 * or a carried object from a different local one with the same label. */
export function ambiguousCustody(plan:CampaignPlan,area:string,item:string,memory?:NarrativeMemory) {
  const local = interactions(plan).filter(e => e.area === area && e.id.startsWith("object:") && e.aliases.includes(item));
  const known = memory?.custody?.filter(c => c.item === item) ?? [];
  return local.length > 1 || known.length > 1 ||
    !!(local.length && known[0]?.objectId && known[0].objectId !== local[0].id);
}
/** Bind newly witnessed changes only. Old saves keep their text labels rather
 * than guessing which character used to have a particular name. */
export function bindCustody(memory:NarrativeMemory | undefined,party:Character[],plan?:CampaignPlan|null,area?:string|null,
  changed:Custody[] = []) {
  const identify = (name?:string) => {
    const matches = party.filter(h => command(h.name) === name || command(characterNarrationName(h,party)) === name);
    return matches.length === 1 ? matches[0].id : undefined;
  };
  for (const c of memory?.custody ?? []) {
    if (changed.includes(c)) {
      c.holderId = identify(c.holder);
      c.ownerId = identify(c.owner);
      const objects = plan && interactions(plan).filter(e => e.area === area && e.id.startsWith("object:") && e.aliases.includes(c.item));
      if (!c.objectId && objects?.length === 1) c.objectId = objects[0].id;
    }
    const holder = c.holderId && party.find(h => h.id === c.holderId);
    const owner = c.ownerId && party.find(h => h.id === c.ownerId);
    if (holder) c.holder = command(characterNarrationName(holder,party));
    if (owner) c.owner = command(characterNarrationName(owner,party));
  }
}
const outbound = /^(?:give|pass|hand|return|deliver|transfer|sell|lend)$/;
const inbound = /^(?:take|accept|receive|collect|retrieve|grab|pick|buy|keep|pocket|borrow|carry|hold|use|claim|steal)$/;
export function transfer(text:string) {
  const first = clauses(text)[0];
  if (interpret(first).clarify || /[.!]\s*\S/.test(first)) return;
  const recipientFirst = first.match(/^(?:I )?(?:hand|give|pass|lend|return|sell) ([\p{Lu}][\p{L}'’-]+(?: [\p{L}'’-]+)?) ((?:the|a|an|one of the|my) .+)$/iu);
  const direct = recipientFirst && !/^(?:the|a|an|my|over|one)$/i.test(recipientFirst[1]) &&
    !/\bto\b/i.test(recipientFirst[2]) ? `${interpret(first).verb} ${recipientFirst[2]} to ${recipientFirst[1]}` : first;
  const normalized = command(direct)
    .replace(/^take (?:charge|control) of /,"hold ").replace(/^take possession of /,"take ")
    .replace(/^(?:pick up|take hold of) /,"take ").replace(/^hand over /,"hand ");
  const {verb, object, from, destination} = interpret(normalized);
  if ((!inbound.test(verb) && !outbound.test(verb)) || !object) return;
  const item = object.replace(/^(?:promised|offered|available|some) /,"").replace(/^one of (.+)s$/,"$1");
  if (!item || /^(?:seat|look|step|breath|moment|turn|chance|cover|shelter|care|advice|notice|way|time|action|lead|place|watch|risk|cost|deal|terms|offer|victory|stool|chair|bench|pause|permission|responsibility|position|note of|stock of)\b/.test(item)) return;
  if (verb === "return" && !destination || verb === "keep" && /\b(?:closed|open|intact|safe|quiet|still)$/.test(item)) return;
  const mode: Custody["mode"] = outbound.test(verb) ? "handoff" : verb === "borrow" ? "loan" :
    verb === "carry" ? "carrying" : verb === "hold" ? "control" : verb === "use" ? "use" : "possession";
  return {item,from,destination,mode,verb};
}

const baseVerb: Record<string,string> = { carries:"carry",passes:"pass",owns:"claim" };
export function narratedTransfer(verb:string, rest:string) {
  const v = verb.toLowerCase();
  const root = baseVerb[v] ?? v.replace(/s(?= (?:over|up)$|$)/,"");
  return transfer(`${root} ${rest}`);
}

/** A named giver can narrate the other side of a requested collection. */
export function receivedFrom(quote:string, actor:string) {
  const match = quote.trim().match(/^(\p{Lu}[\p{L}'’-]*(?: \p{Lu}[\p{L}'’-]*){0,2}) (hands over|hands|gives|passes|lends|sells) ([^.,;!?“”"]+)/u);
  if (!match || command(match[1]) === command(actor)) return;
  const given = narratedTransfer(match[2],match[3]);
  if (!given || given.destination !== command(actor)) return;
  return transfer(`${given.verb === "lend" ? "borrow" : given.verb === "sell" ? "buy" : "receive"} ${given.item} from ${match[1]}`);
}

export function permitsTransfer(text:string, observed:ReturnType<typeof transfer>, actor:string, memory?:NarrativeMemory) {
  const wanted = transfer(text);
  if (!wanted || !observed || (wanted.mode === "handoff") !== (observed.mode === "handoff")) return false;
  if ((wanted.mode === "use") !== (observed.mode === "use")) return false;
  if (wanted.verb !== observed.verb && [wanted.verb, observed.verb].some(v => /^(?:sell|buy|lend|borrow|return|steal)$/.test(v))) return false;
  if (observed.verb === "claim" && wanted.verb !== "claim") return false;
  const item = observed.item.replace(/^(?:one|two|three|both) /,"");
  if (observed.item !== wanted.item && item !== wanted.item && !item.startsWith(`${wanted.item} with `)) return false;
  if (wanted.from && observed.from !== wanted.from) return false;
  if (wanted.mode === "handoff" && (!wanted.destination || observed.destination !== wanted.destination)) return false;
  const prior = memory?.custody?.find(c => c.item === wanted.item);
  if (prior?.owner && prior.owner !== command(actor) && /^(?:give|sell)$/.test(wanted.verb)) return false;
  if (prior?.owner && wanted.verb === "return" && wanted.destination !== prior.owner) return false;
  if (prior && wanted.mode === "handoff" && prior.holder !== command(actor)) return false;
  if (prior && observed.from && prior.holder !== observed.from) return false;
  if (prior && wanted.mode !== "handoff" && prior.holder !== command(actor) && !observed.from) return false;
  return true;
}

// Validation and persistence consume the same positively witnessed event.
export function transferEvidence(memory:NarrativeMemory | undefined, actor:string, text:string, quote:string) {
  const request = transfer(text);
  if (!request || !actor || request.mode === "use") return;
  for (const line of quote.replace(/“[^”]*”|"[^"]*"/g,"").split(/[.!?;]/)) {
    if (thwarted(line) || /\b(?:dream|imagines?|pretends?|before|plans?|might|could|would)\b/i.test(line)) continue;
    for (const clause of line.split(/,\s*/)) {
      const received = receivedFrom(clause,actor);
      const subject = clause.trim().slice(0,actor.length);
      const tail = command(subject) === command(actor) && /^\s/.test(clause.trim().slice(actor.length))
        ? clause.trim().slice(actor.length).trim().replace(/^(?:carefully|gently|quickly|now|finally|quietly) /i,"")
          .replace(/^unties (.+) and takes possession of it$/i,"takes $1") : "";
      const match = tail.match(/^(hands? over|picks? up|\w+) (.+?)(?: and .+)?$/i);
      const observed = received ?? (match ? narratedTransfer(match[1],match[2]) : undefined);
      if (observed && permitsTransfer(text,observed,actor,memory)) return {request,observed};
    }
  }
}

export function recordTransfer(memory:NarrativeMemory, actor:string, text:string, quote:string, witnesses:string[]) {
  const event = transferEvidence(memory,actor,text,quote);
  if (!event) return;
  const {request,observed} = event;
  const {item,mode} = request;
  const prior = memory.custody?.find(c => c.item === item);
  const holder = mode === "handoff" ? request.destination : command(actor);
  if (!holder || holder.length > 400) return;
  const previous = mode === "handoff" ? command(actor) : observed.from ?? prior?.holder;
  if (previous && previous.length > 400) return;
  const owner = mode === "loan" ? prior?.owner ?? previous : /^(buy|sell|give)$/.test(request.verb) ? holder :
    request.verb === "lend" ? prior?.owner ?? previous : prior?.owner;
  memory.custody = [{item,mode,holder,previous,owner,witnesses,quote,objectId:prior?.objectId},
    ...memory.custody?.filter(c => c.item !== item) ?? []];
}

// Match incompatible operations on a shared target before either can commit.
const opposites = [
  [/^(tie|moor|secure)$/, /^(untie|unmoor|release|cut)$/],
  [/^(give|sell|hand|pass|lend|return)$/, /^(give|sell|hand|pass|lend|return|take|collect|grab|keep)$/],
  [/^(cut|sever|destroy|burn|break)$/, /^(use|keep|save|hold|tie|moor|repair|protect|preserve)$/],
  [/^(open|unlock|unbar)$/, /^(close|lock|bar|seal|shut|keep)$/],
  [/^(take|grab|collect|pocket|claim)$/, /^(take|grab|collect|pocket|claim|keep|protect)$/],
  [/^(pull|press|activate)$/, /^(block|prevent|stop|guard)$/],
];
export function conflict(actions:SkillCheckRound["actions"]) {
  if (actions.length !== 2 || actions[0].playerId === actions[1].playerId) return;
  const [a,b] = actions.map(a => interpret(a.text));
  if (a.object === b.object && a.destination && b.destination && a.destination !== b.destination &&
      [a,b].every(o => !o.clarify && /^(turn|set|move|slide|place|insert)$/.test(o.verb))) return a.object;
  if (a.clarify || b.clarify || !opposites.some(([x,y]) =>
    x.test(a.verb) && y.test(b.verb) || y.test(a.verb) && x.test(b.verb))) return;
  const target = (s:string) => s.replace(/^(?:our |my |same |only )+/,"").replace(/ (intact|closed|safe|shut|locked)$/,"");
  const left = target(a.object), right = target(b.object);
  if (!left || !right || words(left).at(-1) !== words(right).at(-1)) return;
  if (left !== right && !/\bsame\b/.test(`${a.object} ${b.object}`) && words(left).length > 1 && words(right).length > 1) return;
  return (left.length >= right.length ? left : right).replace(/\b(\w+) s /g,"$1’s ");
}

export function contestedActions(actions:SkillCheckRound["actions"]) {
  const targets = new Map<number,string>();
  for (let i=0;i<actions.length;i++) for (let j=i+1;j<actions.length;j++) {
    const target = conflict([actions[i],actions[j]]);
    if (target) {
      targets.set(i,target);
      targets.set(j,target);
    }
  }
  return targets;
}
