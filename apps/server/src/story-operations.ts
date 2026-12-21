import type { CampaignPlan, Character, NarrativeMemory, SkillCheckRound } from "@dnd/shared";
import { WeaponKeySchema, gearQuantity, routeDestination } from "@dnd/shared";
import { characterNarrationName } from "./story-narration";
import { inspectionAppeal, passageRequest, purposeAppeal } from "./story-passage";
import { aidRequest, carefulAccess, command, directRequest, interpret, words, thwarted, spokenQuestion } from "./story-intent";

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

// Intercepting a moving object to secure it in place is not a pickup.
// Keep source-qualified grabs, transfers and conditional requests separate.
export function interception(text:string) {
  const pair=text.match(/^((?:grab|catch) (?:the |a )?(?:sliding|rolling|falling|slipping|drifting|loose) [\p{L} -]+) and (secure it (?:away from|on|at|in|against) [\p{L} -]+[.!]?)$/iu);
  if (pair && !/\b(?:from|to|with|by|for)\b/i.test(pair[1]) && !interpret(pair[1]).clarify &&
      !interpret(pair[2].replace(/away from/i,"from")).clarify) return pair.slice(1);
}

export function witnessedInterception(text:string,actor:string,quote:string) {
  const parts=interception(text);
  if (!parts || thwarted(quote) || /[“”"]/.test(quote)) return;
  const target=command(parts[0]).split(" ").slice(1).join(" ");
  const placement=command(parts[1]).slice("secure ".length);
  const lead=command(quote.split(/[,.;!?\n]/)[0]);
  for (const [verb,finish] of [["catches","secures"],["grabs","secures"],["caught","secured"],["grabbed","secured"]]) {
    if (lead===`${command(actor)} ${verb} ${target} and ${finish} ${placement}`) return target;
  }
}

export function accessInspection(text:string) {
  const match=text.match(/^((?:I )?(?:lift|raise|open|uncover)) and ((?:inspect|examine|check|read) (the [\p{L} ’'-]+))[.!]?$/iu);
  if (match && !/\b(?:and|or|then|for|with|before|after|while|to|if|unless|without)\b/i.test(match[3]) && !interpret(match[3]).clarify)
    return [`${match[1]} ${match[3]}`,match[2]];
}

export function clauses(text:string) {
  const aid=aidRequest(text);
  if(aid && !aid.choice) return [text];
  if (passageRequest(text) || inspectionAppeal(text) || purposeAppeal(text)) return [text];
  const parsed = interpret(text);
  const placement=interception(text);
  if (placement) return placement;
  // A present physical action alongside speech belongs to this speaker.
  // Keep instructions about how to perform a task inside the question.
  const concurrent=text.match(/^((?:I )?ask [\p{L} ’'-]+? (?:what|who|where|when|why) [\p{L} ’'-]+?) while (catching|steadying|holding|bracing) (the [\p{L} -]+)[.!]?$/iu);
  if (concurrent && spokenQuestion(concurrent[1]) && !parsed.condition && !parsed.excluded &&
      !/\b(?:how|should|would|could|to|if|and|or)\b/i.test(text)) {
    const verb=concurrent[2].toLowerCase().replace(/ing$/,"").replace(/^brac$/,"brace");
    return [concurrent[1],`${verb} ${concurrent[3]}`];
  }
  if (spokenQuestion(text) || carefulAccess(text) || parsed.condition || parsed.excluded || /[?;"“”]|[.!]\s*\S/.test(text)) return [text];
  // The people being asked supply their names. This is still one request,
  // not a separate instruction for the speaker to hand over an object.
  if (/^(?:i )?ask [\p{L} ’'-]+ to [\p{L} ’'-]+ and give (?:their|his|her) names?(?: for [\p{L} ’'-]+)?[.!]?$/iu.test(text) &&
      !/\b(?:then|and .+ and|for .+ and)\b/i.test(text)) return [text];
  // "Inspect the strip and open shutter" can describe two objects. Never
  // infer a second command from an adjective without an explicit determiner.
  if (/^(inspect|examine|study|check)$/.test(parsed.verb) &&
      /^[^,;.!?]+ and open (?:shutter|door|window|gate|drawer|box|chest)[.!]?$/i.test(text)) return [text];
  // Declining a distraction isn't an additional physical operation.
  if (/^(?:(?:i|we) )?(?:ignore|leave aside|set aside) [^.!?;,]+? and (?:help|assist|aid|inspect|examine|read|ask)\b/i.test(text)) return [text];
  const coordinated=text.match(/^((?:(?:I|we) )?(?:check|inspect|examine|study)) and ((?:steady|repair|secure|lift|brace|hold|move|close|unlock|open) ((?:the|my|our|this|that) [\p{L} -]+))[.!]?$/iu);
  if (coordinated && !interpret(coordinated[3]).clarify)
    return [`${coordinated[1]} ${coordinated[3]}`,coordinated[2]];
  const access=accessInspection(text);
  if (access) return access;
  const sharedObject=text.match(/^((?:I )?(?:unfold|unroll|unpack|lift|carry|raise|steady)) and (help (?:hang|attach|tie|secure|mount|fasten) (the [\p{L} -]+?) (?:on|to|across|against) the [\p{L} -]+)[.!]?$/iu);
  if (sharedObject && !/\b(?:and|or|then)\b/i.test(sharedObject[2]))
    return [`${sharedObject[1]} ${sharedObject[3]}`,sharedObject[2]];
  // A bare "fit" at the end of an inspection is a property, not an
  // instruction to install the item. "Fit it" still needs its own receipt.
  const parts = text.replace(/\s+while asking /i," and ask ").split(/,?\s+(?:and then|then|and)\s+(?=(?:ask|tell|thank|explain|brace|secure|use|inspect|examine|light|open|close|carry|help|place|set|tie|attach|fit(?=\s+\p{L})|repair|give|take|pull|move|turn|read|press|check|steady|hold|lift|unlock)\b)/iu);
  if (parts.every(p => /^(?:promise|ask|tell|thank|explain|greet|offer|say)$/.test(interpret(p).verb))) return [text];
  return parts.length > 6 ? [text] : parts;
}

type Custody = NonNullable<NarrativeMemory["custody"]>[number];
// A shortened reference must resolve to the same saved label on both the
// validation and write paths. Never merge two differently qualified objects.
export function custodyLabel(memory:NarrativeMemory | undefined,item:string) {
  const labels = new Set<string>();
  for (const row of memory?.custody ?? []) {
    if (row.item === item || row.item.endsWith(` ${item}`) || item.endsWith(` ${row.item}`) ||
        row.quantity && `${row.item}s` === item) labels.add(row.item);
  }
  return labels.size > 1 ? undefined : [...labels][0] ?? item;
}

export function nonPossessive(verb:string,object:string) {
  // Keeping a load level describes its posture, not its owner.
  if (/^keeps?$/.test(verb) && /^(?:(?:it|them) level|(?:[\p{L}-]+ ){1,5}(?:steady|balanced|upright))$/u.test(object)) return true;
  if (/^gives?$/.test(verb) && (object==="first aid" || aidRequest(`give ${object}`))) return true;
  if (/^gives?$/.test(verb) && /^(?:their|his|her|my|our|your) names?(?: for [\p{L} ]+)?$/u.test(object)) return true;
  if (/^keeps?$/.test(verb) && /^(?:clear(?: of\b.*)?|[\p{L} -]+ clear of [\p{L} -]+)$/u.test(object)) return true;
  return /^keeps?$/.test(verb) && /^(?:(?:forcing|trying|moving|working|walking|going|looking|pulling|pushing|watching|asking|searching|attempting)\b|(?:his|her|their|my|our) balance\b|.+ (?:closed|open|intact|safe|quiet|still|undisturbed|untouched)$)/.test(object) ||
    /^takes?$/.test(verb) && /^(?:closer look|deep breath|slow breath|careful look|leave of|(?:quiet |brief |short )?moment)\b/.test(object);
}
/** A bare label cannot distinguish two prepared objects in the same room,
 * or a carried object from a different local one with the same label. */
export function ambiguousCustody(plan:CampaignPlan,area:string,item:string,memory?:NarrativeMemory) {
  const local = interactions(plan).filter(e => e.area === area && e.id.startsWith("object:") && e.aliases.includes(item));
  const label = custodyLabel(memory,item);
  if (!label || local.length && label !== item) return true;
  const known = memory?.custody?.filter(c => c.item === label) ?? [];
  return local.length > 1 || known.length > 1 && !known.every(c => c.quantity && c.objectId === known[0].objectId) ||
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
      // Inventory is portable by default. Pin scene props, NPC-held goods
      // and delivery targets, whose physical location affects adjudication.
      if (area && plan?.length==="one-off" && (c.mode==="carrying" || c.mode==="control" || !c.holderId ||
          plan.mainStory.climax?.routes?.some(r=>r.objective?.commands.some(label=>{
            const target=deliveryTarget(label);
            return target && (c.item===target || c.item.endsWith(` ${target}`));
          })))) c.areaId=area;
      if (c.areaId) c.holderPlayerId=party.find(h=>h.id===c.holderId)?.playerId ?? undefined;
      const objects = plan && interactions(plan).filter(e => e.area === area && e.id.startsWith("object:") && e.aliases.includes(c.item));
      if (!c.objectId && objects?.length === 1) c.objectId = objects[0].id;
      if (!c.objectId && !objects?.length) {
        const origin = memory?.actions?.find(a => a.evidence === c.quote);
        if (origin) c.objectId = `prop:${origin.actionId}`;
      }
    }
    const holder = c.holderId && party.find(h => h.id === c.holderId);
    const owner = c.ownerId && party.find(h => h.id === c.ownerId);
    if (holder) c.holder = command(characterNarrationName(holder,party));
    if (owner) c.owner = command(characterNarrationName(owner,party));
  }
}
export function deliveryTarget(label:string) {
  const item=command(label).match(/^(?:return|deliver|give|hand over|bring) ([\p{L} -]+?)(?: to .+)?$/u)?.[1];
  if (item && !/^(?:it|them|this|that|him|her)$/.test(item)) return item;
}
const outbound = /^(?:give|pass|hand|return|deliver|transfer|sell|lend)$/;
const inbound = /^(?:take|accept|receive|collect|retrieve|grab|pick|buy|keep|pocket|borrow|carry|hold|use|claim|steal)$/;
export function promisedCollection(text:string) {
  if (/[?;"“”]|[.!]\s*\S/.test(text) || interpret(text).condition || interpret(text).excluded) return;
  const pair=command(text).match(/^promise ([\p{L}]+) (?:ll |will |to )([\p{L}]+ [\p{L} ]+) and ((?:take|accept|collect) offered [\p{L} -]+)$/u);
  if (!pair || /\b(?:and|then)\b/.test(pair[2]+" "+pair[3])) return;
  return {npc:pair[1],promise:pair[2],collection:pair[3]};
}

/** Only a spoken, plan-owned offer can issue a collection right. Dialogue
 * attribution and availability are checked against the outgoing scene. */
export function witnessedOffer(npc:CampaignPlan["npcs"][number],names:string[],quote:string) {
  const offer=npc.offer;
  if (!offer) return;
  const {terms}=offer;
  const item=command(offer.item), promise=command(offer.promise);
  const line=` ${command(terms)} `;
  if (!item || !promise || !line.includes(` ${item} `) || !line.includes(` ${promise} `) ||
      interpret(offer.promise).clarify || /\b(?:not|never|unless|might|cannot|instead|pretend)\b/i.test(terms)) return;
  const spoken=quote.split(/(?<=[.!?])\s+(?=\p{Lu})/u);
  const matches=spoken.filter(s=>{
    const match=s.match(/^([\p{L} ’'-]+) (?:says|offers|asks|replies|answers|promises),? [“"]([^"”]+)[”"]$/u);
    return match && names.includes(command(match[1])) && match[2]===terms;
  });
  if (matches.length===1) return {item,promise};
}

export function permissionRequest(text:string) {
  if (interpret(text).clarify || /[.!]\s*\S/.test(text)) return;
  const grant=command(text).match(/^(?:let|allow) ([\p{L}]+) (?:to )?take ([\p{L} ]+)$/u);
  if (grant) return {recipient:grant[1],item:grant[2]};
}

// Equipment establishes initial ownership only. A later custody receipt wins.
function uniqueWeapon(party:Character[],lender:Character,item:string) {
  const key=WeaponKeySchema.safeParse(item.replaceAll(" ","_"));
  return key.success && gearQuantity(lender.supplies?.equipment,key.data)===1 &&
    !party.some(h=>h!==lender && gearQuantity(h.supplies?.equipment,key.data));
}

// Only an explicit possessive identifies the intended lender. A story
// handoff can already have put the weapon in the user's hands.
export function namedTool(memory:NarrativeMemory,party:Character[],text:string) {
  const source=text.trim().match(/^(?:I )?use ([\p{L}-]+)['’]s /iu);
  if (!source) return;
  const owners=party.filter(h=>command(characterNarrationName(h,party))===command(source[1]));
  if (owners.length!==1) return;
  const [owner]=owners;
  const rest=text.trim().slice(source[0].length).toLowerCase();
  const item=WeaponKeySchema.options.map(k=>k.replaceAll("_"," ")).find(label=>
    rest.startsWith(`${label} `) && /^(?:from|to|for|on|against|as) /.test(rest.slice(label.length+1)));
  if (!item || !uniqueWeapon(party,owner,item) || custodyLabel(memory,item)!==item) return;
  const known=memory.custody?.filter(c=>c.item===item) ?? [];
  if (known.length>1) return;
  return {owner,item,holderId:known.length ? known[0].holderId : owner.id};
}

export function equipmentOffer(memory:NarrativeMemory,party:Character[],playerId:string,text:string,witnesses:string[],plan:CampaignPlan,area:string) {
  if (!/^(?:I )?lend (?:[\p{L}'’-]+ (?:the|my) [\p{L} -]+|(?:the|my) [\p{L} -]+ to [\p{L}'’-]+)[.!]?$/iu.test(text.trim())) return;
  const request=transfer(text);
  if (request?.verb!=="lend" || request.quantity || request.whole || !request.destination) return;
  const {item,destination}=request;
  const lender=party.find(h=>h.playerId===playerId);
  const recipients=party.filter(h=>command(characterNarrationName(h,party))===destination);
  const recipient=recipients[0];
  if (!lender || recipients.length!==1 || recipient===lender || [lender,recipient].some(h=>
      !h.playerId || !witnesses.includes(h.playerId) || h.hp<=0 || h.supplies?.contactMadness)) return;
  const name=characterNarrationName(lender,party),holder=command(name);
  const who=characterNarrationName(recipient,party);
  const normalized=command(text).replace(/^i /,"").replace(/\bmy /,"");
  if (![`lend ${destination} ${item}`,`lend ${item} to ${destination}`].includes(normalized) ||
      !/^[\p{L}'’-]+$/u.test(name) || party.filter(h=>command(h.name)===holder).length!==1) return;
  if (!uniqueWeapon(party,lender,item) || custodyLabel(memory,item)!==item ||
      interactions(plan).some(e=>e.area===area && e.id.startsWith("object:") && e.aliases.includes(item))) return;
  const known=memory.custody?.filter(c=>c.item===item || c.item.endsWith(` ${item}`)) ?? [];
  const prior=known[0];
  if (prior && (known.length!==1 || prior.item!==item || prior.holderId!==lender.id || prior.holder!==holder ||
      prior.ownerId!==lender.id || prior.quantity || prior.areaId || prior.objectId!==`gear:${item}` || prior.permission ||
      prior.witnesses.length!==witnesses.length || !witnesses.every(id=>prior.witnesses.includes(id)))) return;
  const quote=`${name} offers ${who} the ${item} on loan and waits for a reply.`;
  return {item,holder,recipient,who,name,prior,quote};
}

export function permissionFor(memory:NarrativeMemory|undefined,actor:string,text:string,location:string,witnesses:string[],
  party?:Character[],playerId?:string) {
  const take=transfer(text);
  if (!take || !["take","accept","collect"].includes(take.verb) || take.quantity || take.whole || take.destination) return;
  const shared=(ids?:string[])=>ids?.length===witnesses.length && witnesses.every(id=>ids.includes(id));
  const valid=memory?.custody?.filter(c=>{
    const grant=c.permission;
    if (!grant || c.item!==take.item || take.from && c.holder!==take.from ||
        grant.recipient!==command(actor) || grant.location!==location || !shared(grant.witnesses)) return false;
    if (!grant.loanActionId) return true;
    if (!party || !playerId || !shared(c.witnesses) || c.objectId!==`gear:${c.item}`) return false;
    const recipient=party.find(h=>h.id===grant.recipientId && h.playerId===playerId);
    const lender=party.find(h=>h.id===c.holderId && h.id===c.ownerId);
    const loan=memory.actions?.find(a=>a.actionId===grant.loanActionId);
    return !!recipient && !!lender && lender!==recipient && !!loan && shared(loan.witnesses) &&
      [recipient,lender].every(h=>h.playerId && witnesses.includes(h.playerId) && h.hp>0 && !h.supplies?.contactMadness) &&
      uniqueWeapon(party,lender,c.item) && loan.playerId===lender.playerId && loan.location===location &&
      loan.status==="deferred" && loan.evidence===grant.quote && !loan.check && !loan.conflict &&
      !loan.pendingCommand && !loan.steps?.some(s=>s.done);
  });
  return valid?.length===1 ? valid[0] : undefined;
}

// The infinitive describes the recipient's intended use. It is not proof
// that they have already opened the item.
export function openingHandoff(text:string) {
  const match=text.trim().match(/^(?:agree and )?hand ([\p{L}'’-]+) the ([\p{L}-]+) to open[.!]?$/iu);
  if(match && !/^(?:it|them|him|her|me|us|over|someone|anyone|the)$/i.test(match[1]))
    return {recipient:command(match[1]),item:command(match[2]),action:`Hand the ${match[2]} to ${match[1]}`};
}

// "Take" can describe movement along a shared route. Keep explicit
// collections from a holder and portable items such as a trail map.
export function takingRoute({verb,object,from}:ReturnType<typeof interpret>) {
  return verb==="take" && !from &&
    (/^(?:(?:left|right)(?: hand)? |(?:middle|center|centre) )?(?:(?:screened|tile|tiled) )?(?:path|trail|route|road)(?: through screened fork| across)?$/.test(object) ||
     /^(?:(?:near|far|left|right|main|stone|wooden|spiral) )?(?:stairs|staircase|steps)(?: up| down)?$/.test(object));
}

export function transfer(text:string) {
  if (routeDestination(text)) return;
  if (interception(text) || /^give /i.test(text) && aidRequest(text)) return;
  const handoff=openingHandoff(text);
  const first = handoff?.action ?? directRequest(promisedCollection(text)?.collection ?? clauses(text)[0]);
  if (/^(?:I )?return to\b/i.test(first.trim())) return;
  if (interpret(first).clarify || /[.!]\s*\S/.test(first)) return;
  const recipientFirst = first.match(/^(?:I )?(?:hand|give|pass|lend|return|sell) ([\p{Lu}][\p{L}'’-]+(?: [\p{L}'’-]+)?) ((?:the|a|an|one of the|my) .+)$/iu);
  const direct = recipientFirst && !/^(?:the|a|an|my|over|one)$/i.test(recipientFirst[1]) &&
    !/\bto\b/i.test(recipientFirst[2]) ? `${interpret(first).verb} ${recipientFirst[2]} to ${recipientFirst[1]}` : first;
  const normalized = command(direct)
    // A route after the cargo describes the journey. Keep the recipient
    // and source, and use the same object for requests and receipts.
    .replace(/^(carry [\p{L} -]+?) (?:up|down|along|across|through) (?:[\p{L}-]+ ){0,2}(?:path|track|trail|road|stairs|ramp|bridge|lane|hall|corridor)(?= to | from |$)/u,"$1")
    .replace(/^(carry [\p{L} -]+?) aboard (?:boat|ferry|raft|wagon|ship|cart)(?: for [\p{L} -]+)?$/u,"$1")
    .replace(/^((?:take|collect|receive|accept|retrieve) .+?) for delivery(?: with [\p{L} ]+)?$/u,"$1")
    .replace(/^take (?:charge|control) of /,"hold ").replace(/^take possession of /,"take ")
    .replace(/^(?:pick up|take hold of) /,"take ").replace(/^hand over /,"hand ");
  const operation=interpret(normalized);
  const {verb, object, from, destination} = operation;
  if ((!inbound.test(verb) && !outbound.test(verb)) || !object) return;
  if (takingRoute(operation) && !/^(?:pick up|take (?:hold|possession) of) /.test(command(direct))) return;
  const raw = object.replace(/^(?:promised|offered|available) /,"");
  const label = raw.replace(/^(?:all (?:of )?(?:my )?(?:remaining )?|remaining |rest of )/,"");
  const whole = label !== raw;
  const count = label.match(/^(?:all )?(one of|one|two|three|four|five|both|[1-9]\d{0,3}) (.+)$/);
  const counts:Record<string,number> = {"one of":1,one:1,two:2,both:2,three:3,four:4,five:5};
  const quantity = count ? counts[count[1]] ?? Number(count[1]) : undefined;
  // Normalize only regular count nouns. Do not strip a final s from a
  // singular name such as "glass", or conflate an unspecified plural.
  const item = whole || count && count[1] !== "one" && count[1] !== "1"
    ? (count?.[2] ?? label).replace(/(?<![siu])s$/,"") : count?.[2] ?? label;
  if (!item || /^(?:seat|look|step|breath|moment|turn|chance|cover|shelter|care|advice|notice|way|time|action|lead|place|watch|risk|cost|deal|terms|offer|victory|stool|chair|bench|pause|permission|responsibility|position|note of|stock of)\b/.test(item)) return;
  if (verb === "return" && !destination || nonPossessive(verb,item)) return;
  const mode: Custody["mode"] = outbound.test(verb) ? "handoff" : verb === "borrow" ? "loan" :
    verb === "carry" ? "carrying" : verb === "hold" ? "control" : verb === "use" ? "use" : "possession";
  return {item,from,destination,mode,verb,quantity,whole:whole || undefined};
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
  return transfer(`${given.verb === "lend" ? "borrow" : given.verb === "sell" ? "buy" : "receive"} ${given.whole ? "all " : ""}${given.quantity ?? ""} ${given.item} from ${match[1]}`);
}

export function permitsTransfer(text:string, observed:ReturnType<typeof transfer>, actor:string, memory?:NarrativeMemory) {
  const wanted = transfer(text);
  if (!wanted || !observed || (wanted.mode === "handoff") !== (observed.mode === "handoff")) return false;
  if ((wanted.mode === "use") !== (observed.mode === "use")) return false;
  if (wanted.mode==="carrying" && observed.mode!=="carrying") return false;
  if (wanted.verb !== observed.verb && [wanted.verb, observed.verb].some(v => /^(?:give|sell|buy|lend|borrow|return|steal)$/.test(v))) return false;
  if (observed.verb === "claim" && wanted.verb !== "claim") return false;
  const label = custodyLabel(memory,wanted.item);
  if (!label || custodyLabel(memory,observed.item) !== label && !observed.item.startsWith(`${wanted.item} with `)) return false;
  if (wanted.from && observed.from !== wanted.from) return false;
  if (wanted.mode === "handoff" && (!wanted.destination || observed.destination !== wanted.destination)) return false;
  const source = wanted.mode === "handoff" ? command(actor) : observed.from ?? command(actor);
  const known = memory?.custody?.filter(c => c.item === label) ?? [];
  if (wanted.mode === "handoff" && !known.length && memory?.custody?.some(c =>
    c.item.split(" ").at(-1) === label.split(" ").at(-1) || c.quantity && label.endsWith(` ${c.item}s`))) return false;
  // An uncounted plural is not authorization to move one or all of a stack.
  if (known.length && (wanted.item === `${label}s` || observed.item === `${label}s`)) return false;
  const owned = known.filter(c => c.holder === source);
  if (wanted.whole || observed.whole) {
    if (owned.length !== 1 || !owned[0].quantity || !wanted.whole && !wanted.quantity) return false;
    if ([wanted,observed].some(t => (t.quantity ?? (t.whole ? owned[0].quantity : 1)) !== owned[0].quantity)) return false;
  } else if ((wanted.quantity ?? 1) !== (observed.quantity ?? 1)) return false;
  if (known.length && (owned.length !== 1 || (wanted.quantity ?? 1) > (owned[0].quantity ?? 1))) return false;
  const prior = owned[0];
  if (!wanted.from && observed.from && /^(his|her|their) (pocket|bag|pack|pouch|belt)$/.test(observed.from)) return false;
  if (prior?.quantity && !wanted.whole && prior.quantity > (wanted.quantity ?? 1) &&
      (wanted.mode === "handoff" ? wanted.destination : command(actor)) === source) return false;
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
  for (const line of stepEvidence(text,quote)) {
    if (thwarted(line) || /\b(?:dream|imagines?|pretends?|before|plans?|might|could|would)\b/i.test(line)) continue;
    for (const clause of line.split(/,\s*/)) {
      const received = receivedFrom(clause,actor);
      const subject = clause.trim().slice(0,actor.length);
      const tail = command(subject) === command(actor) && /^\s/.test(clause.trim().slice(actor.length))
        ? clause.trim().slice(actor.length).trim().replace(/^(?:carefully|gently|quickly|now|finally|quietly) /i,"")
          .replace(/^unties (.+) and takes possession of it$/i,"takes $1") : "";
      const match = tail.match(/^(hands? over|picks? up|\w+) (.+?)(?: and .+)?$/i);
      const observed = received ?? (match ? narratedTransfer(match[1],match[2]) : undefined);
      if (!observed || !permitsTransfer(text,observed,actor,memory)) continue;
      const item = custodyLabel(memory,request.item);
      if (!item) continue;
      const handoff = request.mode === "handoff";
      const source = handoff ? command(actor) : observed.from ?? command(actor);
      const prior = memory?.custody?.find(c => c.item === item && c.holder === source);
      const holder = handoff ? request.destination : command(actor);
      const previous = handoff ? command(actor) : observed.from ?? prior?.holder;
      if (!holder || holder.length > 400 || previous && previous.length > 400) continue;
      const owner = request.mode === "loan" || request.verb === "lend" ? prior?.owner ?? previous :
        /^(buy|sell|give)$/.test(request.verb) ? holder : prior?.owner;
      const moved = request.quantity ?? (request.whole ? prior?.quantity : undefined) ?? 1;
      return {request,observed,item,prior,holder,previous,owner,moved};
    }
  }
}

/** A just-witnessed, unattended everyday prop can be picked up directly.
 * Use the latest action only: an older sighting cannot prove current access. */
export function witnessedPickup(memory:NarrativeMemory,party:Character[],actor:Character,text:string,
  location:string,witnesses:string[]) {
  const request = transfer(text);
  const last = memory.actions?.[0];
  if (!actor.playerId || !witnesses.includes(actor.playerId) || !last?.evidence || last.location !== location ||
      !["resolved","success"].includes(last.status) || !witnesses.every(id => last.witnesses?.includes(id)) ||
      !request?.from || !/^(?:take|collect|pick up) (?:ordinary|spare) (?:tools|rope|paper|chalk|cloth) from (?:workshop |work )?(?:table|bench|shelf|workbench)$/.test(command(text)) ||
      !/^(?:take|collect)$/.test(request.verb) || request.destination || /[?;"“”]|[.!]\s*\S/.test(text)) return;
  const noun = request.item.split(" ").at(-1)!;
  if (memory.custody?.some(c => c.item.split(" ").includes(noun) || `${c.item}s` === noun) ||
      memory.world?.some(f => command(f.subject).split(" ").includes(noun)) ||
      /\b(?:guarded|trapped|locked|dangerous|forbidden|belongs?|permission|cannot|can't|must not|do not|leave alone)\b/i.test(last.evidence)) return;
  const finder = party.find(h => h.playerId === last.playerId);
  if (!finder) return;
  const [first,...rest] = last.evidence.split(/(?<=[.!?])\s+/);
  const lead = `${command(characterNarrationName(finder,party))} finds ${request.item} on `;
  if (!command(first).startsWith(lead) || rest.some(s => command(s).split(" ").includes(noun))) return;
  const [source,other,...extra] = command(first).slice(lead.length).split(" and ");
  if (extra.length || other && !/^(?:repair )?note beneath ledger$/.test(other)) return;
  if (source !== request.from && source !== `workshop ${request.from}`) return;
  const name = characterNarrationName(actor,party);
  const quote = `${name} ${request.verb === "collect" ? "collects" : "takes"} the ${request.item} from the ${request.from}.`;
  if (transferEvidence(memory,name,text,quote)) return {quote,item:request.item};
}

/** Finish only the holder's handoff. A waiting carrier still chooses where to go. */
export function waitingHandoff(memory:NarrativeMemory,party:Character[],actor:Character,text:string,
  location:string,witnesses:string[]) {
  const request = transfer(text);
  if (!request || !/^(hand|pass)$/.test(request.verb) || request.quantity || request.whole || request.from ||
      request.item.length >= 80 || interpret(text).clarify || !/^[\p{L} -]+[.!]?$/u.test(text) ||
      !actor.playerId || !witnesses.includes(actor.playerId)) return;
  const receivers = party.filter(h => h !== actor && h.playerId && witnesses.includes(h.playerId) &&
    command(characterNarrationName(h,party)) === request.destination);
  if (receivers.length !== 1) return;
  const receiver = receivers[0];
  const name = characterNarrationName(actor,party);
  // Open requests sort ahead of the newest finished action. A past refusal
  // cannot stand in for a carrier's current request after another decision.
  const latest=memory.actions?.find(a=>a.playerId===receiver.playerId &&
    ["resolved","success","failure","blocked","denied","abandoned"].includes(a.status));
  const waiting = memory.actions?.filter(a => {
    if (a.playerId !== receiver.playerId || a.location !== location ||
        !(a.status==="deferred" || a===latest && a.status==="blocked" && a.evidence &&
          command(a.evidence).includes(`${command(name)} is holding it`) && /\bcannot carry\b/i.test(a.evidence)) ||
        a.check || a.conflict || a.witnesses?.length !== witnesses.length || !witnesses.every(id => a.witnesses!.includes(id)) ||
        /[?;"“”]|[.!]\s*\S/.test(a.intent)) return false;
    const carry = transfer(a.intent.replace(/\btowards?\b/i,"to"));
    return carry?.verb === "carry" && !carry.from && !carry.quantity && !carry.whole &&
      custodyLabel(memory,carry.item)===custodyLabel(memory,request.item);
  });
  if (waiting?.length !== 1) return;
  const recipient = characterNarrationName(receiver,party);
  const quote = `${name} ${request.verb === "hand" ? "hands" : "passes"} the ${request.item} to ${recipient}.`;
  const prior = transferEvidence(memory,name,text,quote)?.prior;
  if (!prior || prior.quantity || prior.holderId && prior.holderId !== actor.id ||
      !witnesses.every(id => prior.witnesses.includes(id)) || quote.length > 400) return;
  return {receiver,quote,question:`${recipient}, where do you take the ${request.item}?`};
}

/** Split a setback only when it concerns the next submitted operation.
 * "Ada takes the ring, but fails to take it" must remain one assertion. */
export function stepEvidence(intent:string,quote:string) {
  const parts = clauses(intent);
  const next = parts[1] && interpret(parts[1]);
  return quote.replace(/“[^”]*”|"[^"]*"/g,"").split(/[.!?;]/).flatMap(line => {
    const [prefix,rest] = line.split(/,\s*but\s+/i);
    if (next && rest && next.object && thwarted(rest) && next.verb !== interpret(parts[0]).verb &&
        command(rest).endsWith(`${next.verb} ${next.object}`)) return [prefix,rest];
    return [line];
  });
}

export function recordTransfer(memory:NarrativeMemory, actor:string, text:string, quote:string, witnesses:string[]) {
  const event = transferEvidence(memory,actor,text,quote);
  if (!event) return;
  const {request,item,prior,holder,previous,owner,moved} = event;
  const {mode} = request;
  if (memory.offers) memory.offers=memory.offers.filter(o=>o.item!==item);
  const remainder = (prior?.quantity ?? 1) - moved;
  const merge = memory.custody?.find(c => c !== prior && c.item === item && c.holder === holder &&
    c.owner === owner && c.objectId === prior?.objectId && c.witnesses.length === witnesses.length &&
    witnesses.every(id => c.witnesses.includes(id)));
  const quantity = merge ? moved + (merge.quantity ?? 1) : request.quantity ?? (prior?.quantity ? moved : undefined);
  memory.custody = [{item,mode,holder,previous,owner,witnesses,quote,objectId:prior?.objectId,quantity,areaId:prior?.areaId},
    ...(prior && remainder > 0 ? [{...prior,quantity:remainder}] : []),
    ...memory.custody?.filter(c => c !== prior && c !== merge) ?? []];
  return event;
}

// Candidates for one joint handoff. Validation still requires a witnessed
// hospitality request or two distinct successful gathering receipts.
export function sharedServing(intents:string[]) {
  if (intents.length!==2 || intents[0]!==intents[1]) return;
  const shares=intents[0].trim().match(/^hand the ([\p{L}]+ [\p{L}]+s) you have to (\p{L}+(?: \p{L}+)?)[.!]?$/iu);
  if(shares && !/(?:ss|us|is)$/i.test(shares[1]) &&
      !/^(?:all|both|only|last|same|two|three|four|five|six|seven|eight|nine|ten) /i.test(shares[1]))
    return {item:command(shares[1]),recipient:shares[2],holder:command(shares[2]),shares:true as const};
  const match=intents[0].trim().match(/^give (\p{L}+(?: \p{L}+)?) (a (?:cup|glass|bowl|plate|slice|piece) of [\p{L}]+)[.!]?$/iu);
  const gift=match && transfer(intents[0]);
  if (!match || !gift || gift.destination!==command(match[1]) || gift.item!==command(match[2]) ||
      !/ (?:water|tea|milk|juice|broth|soup|bread|food|stew|fruit|rice|porridge)$/.test(gift.item)) return;
  return {item:gift.item,recipient:match[1],holder:gift.destination,serving:match[2]};
}

export function servingQuote(gift:NonNullable<ReturnType<typeof sharedServing>>,actors:string[]) {
  if(gift.shares) return `${actors.join(" and ")} each hand ${gift.recipient} the ${gift.item} they gathered.`;
  return `${actors.join(" and ")} give ${gift.recipient} ${gift.serving} together.`;
}

// Only the most recent completed work of each giver can establish a
// separate share. Never infer ownership from another seat's offer.
export function gatheredShares(memory:NarrativeMemory|undefined,item:string,location:string,
  witnesses:string[],ids:(string|undefined)[],actors:string[]) {
  const noun=item.split(" ").at(-1)!;
  if(!memory || !/^\p{L}+ \p{L}+s$/u.test(item) || ids.length!==2 || new Set(ids).size!==2 ||
      actors.length!==2 || new Set(actors.map(command)).size!==2 ||
      memory.custody?.some(c=>c.item.split(" ").some(w=>w===noun || `${w}s`===noun)) ||
      memory.world?.some(f=>command(f.subject)===item)) return false;
  const records=ids.map(id=>memory.actions?.find(a=>a.playerId===id && a.status!=="pending"));
  if(!records[0]?.actionId || records[0].actionId===records[1]?.actionId ||
      !records.some((a,i)=>command(a?.evidence ?? "").startsWith(`${command(actors[i])} gathers more ${item}`))) return false;
  return records.every((a,i)=>{
    if(!a?.actionId || !a.check || a.conflict || a.status!=="success" || a.location!==location ||
        !witnesses.includes(a.playerId) || !witnesses.every(id=>a.witnesses?.includes(id)) ||
        ![ `help gather ${item}`,`gather ${item}` ].includes(command(a.intent))) return false;
    const words=command(a.evidence ?? "");
    const actor=command(actors[i]);
    const start=["gathers","gathers more","catches"].map(v=>`${actor} ${v} ${item}`)
      .find(prefix=>`${words} `.startsWith(`${prefix} `));
    if(!start) return false;
    const rest=words.slice(start.length).trim();
    if(!rest) return true;
    if(/\b(?:but|except|only|without|drops?|loses?|gives?|returns?|leaves?|spends?|fails?|cannot|not|never|passes|sends?|puts?|sells?|steals?|takes?|hands? (?:over|them|it))\b/.test(rest)) return false;
    return /^(?:from|off|into|in) [\p{L} -]+$/u.test(rest) &&
      (rest.endsWith(`in ${actor} s hands`) || rest.split(" ").length<=4) ||
      /^before [\p{L} -]+ and gathers them (?:from|off|into|in) [\p{L}-]+$/u.test(rest);
  });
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
export function reciprocal(giver:string,receiver:string,from?:string,to?:string) {
  if (!from || !to || command(from) === command(to)) return false;
  const release = transfer(giver), receipt = transfer(receiver);
  return !!release && !!receipt && release.item === receipt.item &&
    (release.quantity ?? (release.whole ? "all" : 1)) === (receipt.quantity ?? (receipt.whole ? "all" : 1)) &&
    release.destination === command(to) && receipt.from === command(from) &&
    (/^(give|hand|pass|return|deliver|transfer)$/.test(release.verb) && /^(take|accept|receive|collect)$/.test(receipt.verb) ||
     release.verb === "lend" && receipt.verb === "borrow" || release.verb === "sell" && receipt.verb === "buy");
}

export function conflict(actions:SkillCheckRound["actions"],actors?:string[]): string | undefined {
  if (actions.length !== 2 || actions[0].playerId === actions[1].playerId) return;
  if (sharedServing(actions.map(a=>a.text))) return;
  const destination = routeDestination(actions[0].text);
  if (destination && destination === routeDestination(actions[1].text)) return;
  const [leftParts,rightParts] = actions.map(a => clauses(a.text));
  if (leftParts.length > 1 || rightParts.length > 1) {
    for (const text of leftParts) for (const other of rightParts) {
      const target = conflict([{...actions[0],text},{...actions[1],text:other}],actors);
      if (target) return target;
    }
    return;
  }
  const [a,b] = actions.map(a => interpret(a.text.replace(/^pick up /i,"take ")));
  const [first,second] = actions.map(a => transfer(a.text));
  if(!first && !second && takingRoute(a) && takingRoute(b) && a.object===b.object && a.destination===b.destination &&
      !a.clarify && !b.clarify) return;
  if (reciprocal(actions[0].text,actions[1].text,actors?.[0],actors?.[1]) ||
      reciprocal(actions[1].text,actions[0].text,actors?.[1],actors?.[0])) return;
  if (first && second && first.item === second.item && [first.mode,second.mode].includes("handoff") &&
      [first,second].some(t => t.whole || /^(?:lend|borrow|sell|buy)$/.test(t.verb))) return first.item;
  const settings = actions.map(({text}) => command(text).match(/^(?:select |choose |(?:move|turn|set) selector to )(\p{L}+)(?: (\p{L}+))?$/u));
  if (settings[0] && settings[1] && settings[0][1]!==settings[1][1] && settings[0][2]===settings[1][2] &&
      (settings[0][2] || [a,b].some(o=>o.object==="selector") ||
       settings.every(s=>/^(north|south|east|west|middle|left|right)$/.test(s![1])))) return "selector";
  const sockets = actions.map(({text}) => command(text).match(/^(?:place|put|insert|move|set) peg (?:in|into|to) (\p{L}+) socket$/u)?.[1]);
  if (sockets[0] && sockets[1] && sockets[0] !== sockets[1]) return "peg";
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

export function contestedActions(actions:SkillCheckRound["actions"],actors?:string[]) {
  const targets = new Map<number,string>();
  for (let i=0;i<actions.length;i++) for (let j=i+1;j<actions.length;j++) {
    const target = conflict([actions[i],actions[j]],actors && [actors[i],actors[j]]);
    if (target) {
      targets.set(i,target);
      targets.set(j,target);
    }
  }
  return targets;
}
