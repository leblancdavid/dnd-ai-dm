import type { CampaignPlan, NarrativeMemory, SkillCheckRound } from "@dnd/shared";
import { command, interpret, words, thwarted } from "./story-intent";

// IDs are derived from immutable plan coordinates, never model-generated names.
// Rebuild the private lookup on load, including for campaigns predating this index.
type Entity = { id: string; area: string; aliases: string[] };
const indexes = new WeakMap<CampaignPlan,Entity[]>();
export function interactions(plan: CampaignPlan) {
  const cached = indexes.get(plan);
  if (cached) return cached;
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
  return result;
}

export function clauses(text:string) {
  const parsed = interpret(text);
  if (parsed.condition || parsed.excluded || /[?;"“”]|[.!]\s*\S/.test(text)) return [text];
  // Declining a distraction isn't an additional physical operation.
  if (/^(?:(?:i|we) )?(?:ignore|leave aside|set aside) [^.!?;,]+? and (?:help|assist|aid|inspect|examine|read|ask)\b/i.test(text)) return [text];
  const parts = text.split(/\s+(?:and then|then|and)\s+(?=(?:ask|tell|thank|explain|brace|secure|use|inspect|examine|light|open|close|carry|help|place|set|tie|attach|fit|repair|give|take|pull|move|turn|read|press|check)\b)/i);
  return parts.length > 6 ? [text] : parts;
}

type Custody = NonNullable<NarrativeMemory["custody"]>[number];
const outbound = /^(?:give|pass|hand|return|deliver|transfer|sell|lend)$/;
const inbound = /^(?:take|accept|receive|collect|retrieve|grab|pick|buy|keep|pocket|borrow|carry|hold|use|claim|steal)$/;
export function transfer(text:string) {
  const first = clauses(text)[0];
  if (interpret(first).clarify || /[.!]\s*\S/.test(first)) return;
  const recipientFirst = first.match(/^(?:I )?(?:hand|give|pass|lend) ([\p{Lu}][\p{L}'’-]+) ((?:the|a|an|one of the|my) .+)$/iu);
  const direct = recipientFirst && !/^(?:the|a|an|my|over|one)$/i.test(recipientFirst[1]) &&
    !/\bto\b/i.test(recipientFirst[2]) ? `${interpret(first).verb} ${recipientFirst[2]} to ${recipientFirst[1]}` : first;
  const normalized = command(direct)
    .replace(/^take (?:charge|control) of /,"hold ").replace(/^take possession of /,"take ")
    .replace(/^(?:pick up|take hold of) /,"take ").replace(/^hand over /,"hand ");
  const {verb, object, from, destination} = interpret(normalized);
  if ((!inbound.test(verb) && !outbound.test(verb)) || !object) return;
  const item = object.replace(/^(?:promised|offered|available|some) /,"").replace(/^one of (.+)s$/,"$1");
  if (!item || /^(?:seat|look|step|breath|moment|turn|chance|cover|shelter|care|advice|notice|way|time|action|lead|place|watch|risk|cost|deal|terms|offer)\b/.test(item)) return;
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
  const match = quote.trim().match(/^([\p{L}'’-]+) (hands over|hands|gives|passes|lends) ([^.,;!?“”"]+)/iu);
  if (!match || command(match[1]) === command(actor)) return;
  const given = narratedTransfer(match[2],match[3]);
  if (!given || given.destination !== command(actor)) return;
  return transfer(`receive ${given.item} from ${match[1]}`);
}

export function permitsTransfer(text:string, observed:ReturnType<typeof transfer>, actor:string, memory?:NarrativeMemory) {
  const wanted = transfer(text);
  if (!wanted || !observed || (wanted.mode === "handoff") !== (observed.mode === "handoff")) return false;
  if (wanted.mode === "use" && observed.mode !== "use") return false;
  if (observed.verb === "claim" && wanted.verb !== "claim") return false;
  const item = observed.item.replace(/^(?:one|two|three|both) /,"");
  if (observed.item !== wanted.item && item !== wanted.item && !item.startsWith(`${wanted.item} with `)) return false;
  if (wanted.from && observed.from !== wanted.from) return false;
  if (wanted.mode === "handoff" && (!wanted.destination || observed.destination !== wanted.destination)) return false;
  const prior = memory?.custody?.find(c => c.item === wanted.item);
  if (prior && wanted.mode === "handoff" && prior.holder !== command(actor)) return false;
  if (prior && observed.from && prior.holder !== observed.from) return false;
  if (prior && wanted.mode !== "handoff" && prior.holder !== command(actor) && !observed.from) return false;
  return true;
}

export function recordTransfer(memory:NarrativeMemory, actor:string, text:string, quote:string, witnesses:string[]) {
  const request = transfer(text);
  if (!request || !actor || request.mode === "use" || thwarted(quote.split(/[.!?;]/)[0])) return;
  const {item,mode} = request;
  const line = words(quote.replace(/“[^”]*”|"[^"]*"/g,"").split(/[.!?;,]/)[0]).join(" ");
  const received = receivedFrom(quote,actor);
  const start = ` ${line} `.indexOf(` ${command(actor)} `);
  if (start < 0) return;
  const tail = line.slice(start+command(actor).length).trim();
  const evidence = tail.replace(/^(?:carefully|gently|quickly|now|finally) /,"")
    .replace(/^unties (.+) and takes possession of it$/, "takes $1");
  const match = evidence.match(/^(hands? over|picks? up|\w+) (.+?)(?: and .+)?$/);
  if (!permitsTransfer(text,received ?? (match ? narratedTransfer(match[1],match[2]) : undefined),actor,memory)) return;
  const prior = memory.custody?.find(c => c.item === item);
  const holder = mode === "handoff" ? request.destination : command(actor);
  if (!holder || holder.length > 400) return;
  const previous = mode === "handoff" ? command(actor) : request.from ?? received?.from ?? prior?.holder;
  if (previous && previous.length > 400) return;
  const owner = mode === "loan" ? prior?.owner ?? previous : request.verb === "buy" ? holder :
    request.verb === "lend" ? previous : prior?.owner;
  memory.custody = [{item,mode,holder,previous,owner,witnesses,quote},
    ...memory.custody?.filter(c => c.item !== item) ?? []];
}

// Match incompatible operations on a shared target before either can commit.
const opposites = [
  [/^(cut|sever|destroy|burn|break)$/, /^(use|keep|save|hold|tie|moor|repair|protect|preserve)$/],
  [/^(open|unlock|unbar)$/, /^(close|lock|bar|seal|shut)$/],
  [/^(take|grab|collect|pocket|claim)$/, /^(take|grab|collect|pocket|claim|keep|protect)$/],
  [/^(pull|press|activate)$/, /^(block|prevent|stop|guard)$/],
];
export function conflict(actions:SkillCheckRound["actions"]) {
  if (actions.length !== 2 || actions[0].playerId === actions[1].playerId) return;
  const [a,b] = actions.map(a => interpret(a.text));
  if (a.clarify || b.clarify || !opposites.some(([x,y]) =>
    x.test(a.verb) && y.test(b.verb) || y.test(a.verb) && x.test(b.verb))) return;
  const target = (s:string) => s.replace(/^(?:our |my |same |only )+/,"");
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
