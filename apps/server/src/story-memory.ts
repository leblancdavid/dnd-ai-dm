import { z } from "zod";
import {keepsakeAction} from "./story-keepsakes";
import { NpcFacetSchema, RecordQuestUpdateSchema, StoryStageSchema, storyNarrationParts, type CampaignPlan, type Character, type NarrativeMemory,
  type PartyScenes, type SkillCheckRound } from "@dnd/shared";
import { characterNarrationName, storyNarration } from "./story-narration";
import { controlSnapshot, currentFact, journeyOptions, keyOf, meaningfulOutcome, openAction, pendingRelease, proposedTripText, releaseRequest, releaseTarget, superseded } from "./story-state";
import { inspectionPassage, inspectionPreview, isControlRequest, lockedKeys, locksBoard, needsStationInput, puzzleActionEvidence, puzzleTransition, socketPreview, stationRequest } from "./story-puzzles";
import {preparationClarification} from "./story-readiness";
import { blockedStations, missingStationInput } from "./story-route";
import { locationEvidence, npcNames, npcPresence } from "./story-presence";
import { actorMention, preparedSequence, subjectMatch, command, thwarted, checkSetback, causalResult, matchesAction, objectiveCommand, inspectionResult, interpret, words, repeatedState, completedIntent, confirmsVerb, resemblesObjective, assertedEvidence, introductionQuestion, introExchange, executesUnconfirmed, fasteningPassage, approachedFastening, nonEvent } from "./story-intent";
import { climaxArea, direct, localContacts, observationSubject, oppositionAt, record, requestedServing } from "./story-director";
import { approachedSpeaker, caughtObjectFinding, helpAndAsk, helpExchange } from "./story-intent";
import { validRescueCall } from "./story-benefits";
import { pulledClear } from "./moving-items";
import type { InspectionProof } from "./story-round";
import { unavailableCover } from "./story-roster";
import { accessInspection, equipmentOffer, namedTool, openingHandoff, permissionFor, permissionRequest, promisedCollection, witnessedOffer } from "./story-operations";
import { ambiguousCustody, clauses, conflict, custodyLabel, interception, narratedTransfer, nonPossessive, permitsTransfer, receivedFrom, reciprocal, sharedServing, takingRoute, transfer, transferEvidence, witnessedInterception } from "./story-operations";

import { groupEvidence, groupTravelSchema, preservesPassengers, saveGroup } from "./story-transport";
import { bindDiscoveries, observationGraph } from "./story-graph";
const quote = z.string().trim().min(1).max(400);
const index = z.number().int().min(0).max(15);
const hints = ["notice", "compare", "fallback"] as const;
const label = z.string().trim().min(1).max(80);
export const outcomesSchema = z.array(z.object({
  action: z.number().int().nonnegative(), quote,
  proposedJourney:z.object({npc:index,from:label,to:label,preparationId:label.optional()}).optional(),
  together: z.array(index).min(2).optional().describe("Only for joint work: all cooperating action indices, including this one."),
  status: z.enum(["success", "failure", "resolved", "blocked", "attempted", "deferred", "partial", "denied", "pending-effect", "abandoned"]),
})).max(32);
export const storyUpdateSchema = z.object({
  groupTravel:groupTravelSchema.optional(),
  deduction: quote.optional().describe("A hypothesis voiced by a player, not established truth."),
  world: z.array(z.object({ subject: label, quote })).max(6).optional(),
  npcs: z.array(z.object({ npc: index, facet: NpcFacetSchema, hero: label.optional(), quote })).max(6).optional(),
  developments: z.array(z.object({ index, quote })).max(4).optional(),
  pronunciations: z.array(z.object({ name: label, sounds: label.regex(/^[\p{L}\p{M} '’-]+$/u) })).max(4).optional(),
  knowledge: z.array(z.object({ fact: quote, characterIds: z.array(label).min(1) })).max(6).optional(),
  journal: RecordQuestUpdateSchema.optional(),
  milestone: z.object({ index, stage: StoryStageSchema, quote }).optional(),
  complete: z.array(z.object({ actionId: label, quote })).max(16).optional(),
  purpose: label.optional().describe("Stable short goal of the next decision, e.g. cross river."),
  focus: label.optional().describe("Stable subject or object ID for that purpose, e.g. ferry rope."),
  goal: quote.nullable().optional(),
  danger: quote.nullable().optional(),
  fact: quote.optional(),
  settled: z.array(z.object({ index, quote })).optional().describe("Deferred action indices just resolved, with evidence."),
  callback: z.object({ quote, npc: index.optional() }).optional(),
  puzzle: z.object({
    index, quote, kind: z.enum(["clue", "test", "progress", "solved", "bypassed"]),
    steps: z.array(index).min(1).max(4).optional().describe("Newly completed mechanics.steps indices in order."),
    moves: z.array(index).min(1).max(4).optional().describe("Indices of the prepared moves performed, in order."),
    alternative: quote.optional().describe("Quote how a different approach satisfied the rule."),
    cost: quote.optional().describe("Quote the accepted cost of a bypass."),
    hint: z.enum(hints).optional(),
  }).optional(),
  outcomes: outcomesSchema.optional(),
}).describe("Private memory for this beat. Use exact quotes from the prose; null clears a goal or danger. Indices are zero-based.");
export type StoryUpdate = z.infer<typeof storyUpdateSchema> & { puzzle?: { reset?: boolean } };

// The wire format can point into the current draft. Only resolved, verbatim evidence is persisted.
const reference = z.union([index, quote]).describe("Use the zero-based spoken paragraph number. Only for long or shared paragraphs, copy an exact excerpt. Never summarize.");
const cited = <T extends z.ZodRawShape>(schema: z.ZodObject<T>) => schema.extend({ quote: reference });
export const decisionStorySchema = storyUpdateSchema.extend({
  puzzle: cited(storyUpdateSchema.shape.puzzle.unwrap()).optional(),
  fact: reference.optional(), goal: reference.nullable().optional(),
  danger: reference.nullable().optional().describe("Cite only the active threat. For an opponent, quote one sentence naming the foe and action, separate from dialogue, cover and other hazards. Preserve physical hazards independently in world."),
  deduction: reference.optional(),
  callback: cited(storyUpdateSchema.shape.callback.unwrap()).optional(),
  milestone: cited(storyUpdateSchema.shape.milestone.unwrap()).optional(),
  journal: RecordQuestUpdateSchema.extend({ text: reference }).optional(),
  knowledge: z.array(storyUpdateSchema.shape.knowledge.unwrap().element.extend({ fact: reference })).max(6).optional(),
  world: z.array(cited(storyUpdateSchema.shape.world.unwrap().element)).max(6).optional(),
  npcs: z.array(cited(storyUpdateSchema.shape.npcs.unwrap().element)).max(6).optional(),
  developments: z.array(cited(storyUpdateSchema.shape.developments.unwrap().element)).max(4).optional(),
  complete: z.array(cited(storyUpdateSchema.shape.complete.unwrap().element)).max(16).optional(),
  settled: z.array(cited(storyUpdateSchema.shape.settled.unwrap().element)).optional(),
  outcomes: z.array(outcomesSchema.element.omit({proposedJourney:true}).extend({
    quote: reference,
  })).max(32).optional(),
});

export function expandEvidence(note: z.infer<typeof decisionStorySchema>, draft: string,
  actors: { name: string; text: string }[] = [], reject?: (reason: string) => void): StoryUpdate | undefined {
  const { outcomes: references, ...rest } = note;
  // Audio clips intentionally split long paragraphs, including the first
  // sentence. Paragraph citations refer to the displayed prose, not clip IDs.
  const blocks = new Map<number, string>();
  for (const { paragraph, text } of storyNarrationParts(draft))
    blocks.set(paragraph, [blocks.get(paragraph), text].filter(Boolean).join(" "));
  const paragraphs = [...blocks.values()];
  if (!paragraphs.length && references?.length) {
    reject?.("No narration was sent. Write the spoken result as normal text before calling ask_player, then cite paragraph 0.");
    return;
  }
  const resolve = (value: unknown) => {
    if (typeof value === "number" || typeof value === "string" && /^\d{1,2}$/.test(value))
      return paragraphs[Number(value)] ?? "";
    if (typeof value !== "string") return value;
    const exact = storyNarration(value).join(" ");
    if (exact && paragraphs.some(p => p.includes(exact))) return exact;
    // Recover typographic punctuation only, never substitute a similar claim.
    const normalize = (s: string) => s.replace(/[“”]/g,'"').replace(/[’‘]/g,"'").replace(/[–—]/g,"-");
    const matches = paragraphs.flatMap(line => {
      const start = normalize(line).indexOf(normalize(exact));
      return start < 0 ? [] : [line.slice(start,start+exact.length)];
    });
    if (exact && matches.length === 1) return matches[0];
    // A unique complete sentence differing only in terminal punctuation
    // can be mapped without substituting a claim or dropping a qualifier.
    const comparable = (s:string) => normalize(s).trim().replace(/\.$/,"")
      .replace(/(?<=\p{L})[,;:](?=\s)/gu,"").replace(/\s+/g," ");
    const sentences = paragraphs.flatMap(p => p.split(/(?<=[.!?])\s+/)).filter(s => comparable(s) === comparable(exact));
    return exact && sentences.length === 1 ? sentences[0] : value;
  };
  for (const key of ["goal","danger","fact","deduction"] as const)
    if (rest[key] != null) Object.assign(rest, { [key]: resolve(rest[key]) });
  for (const key of ["world","npcs","developments","knowledge","complete","settled","journal","milestone","callback","puzzle"] as const) {
    const value = rest[key];
    if (!value) continue;
    const expand = (item: object) => {
      const field = key === "journal" ? "text" : key === "knowledge" ? "fact" : "quote";
      return { ...item, [field]: resolve(Reflect.get(item, field)) };
    };
    Object.assign(rest, { [key]: Array.isArray(value) ? value.map(expand) : expand(value) });
  }
  const outcomes: StoryUpdate["outcomes"] = [];
  const sharedBlock=actors.length>1 && paragraphs.length===1 && references?.length===actors.length &&
    references.every(o=>!o.together && (typeof o.quote==="number" || /^\d{1,2}$/.test(o.quote))) &&
    actors.every((_,i)=>references.some(o=>o.action===i));
  for (const entry of references ?? []) {
    const reference = typeof entry.quote === "number" || /^\d{1,2}$/.test(entry.quote) ? Number(entry.quote) : undefined;
    let quote = reference === undefined ? String(resolve(entry.quote)) : paragraphs[reference];
    const actor = actors[entry.action];
    if (actor && !entry.together) {
      const supports = (line: string) => actorMention(line, actor.name) && subjectMatch(actor.text, line, entry.status);
      // A second actor can mention the first actor's result. If both cite
      // that paragraph, rebind only when each has a unique actor-led result.
      if (reference!==undefined && references?.some(other=>other!==entry && !other.together &&
          other.action!==entry.action && Number(other.quote)===reference)) {
        const own=actors.map(a=>paragraphs.filter(line=>command(line).startsWith(`${command(a.name)} `) &&
          actorMention(line,a.name) && subjectMatch(a.text,line)));
        if (own.every(lines=>lines.length===1 && lines[0].length<=400) &&
            new Set(own.flat()).size===actors.length) quote=own[entry.action][0];
      }
      // One spoken paragraph can contain several complete actor turns.
      // Resolve a paragraph-number mismatch before partitioning it.
      if (reference!==undefined && !quote && sharedBlock &&
          supports(paragraphs[0])) quote=paragraphs[0];
      // Partition only at an explicit change of actor, never inside dialogue
      // or at a qualifying sentence. Keep each result and its consequences.
      if (reference!==undefined && quote && (quote.length>400 || sharedBlock) && actors.length>1 && !/["“”]/.test(quote)) {
        const passages:{owner:string;line:string}[]=[];
        for (const sentence of quote.split(/(?<=[.!?])\s+/)) {
          const names=actors.filter(a=>actorMention(sentence,a.name));
          if (names.length>1 || names.length && !command(sentence).startsWith(`${command(names[0].name)} `)) {
            passages.length=0;
            break;
          }
          const prior=passages.at(-1);
          if (names.length && names[0].name!==prior?.owner) passages.push({owner:names[0].name,line:sentence});
          else if (prior) prior.line+=` ${sentence}`;
          else break;
        }
        const own=passages.filter(p=>p.owner===actor.name);
        const distinct=passages.length===actors.length && actors.every((a,i)=>{
          const part=passages.find(p=>p.owner===a.name);
          return part && part.line.length<=400 && subjectMatch(a.text,part.line,references?.find(o=>o.action===i)?.status);
        });
        if ((quote.length>400 || distinct) && own.length===1 && supports(own[0].line)) quote=own[0].line;
      }
      // A short citation can omit a second operation the same actor actually
      // performed. Recover only a unique, complete paragraph and submit it
      // to all ordinary ordering, check and consequence validators below.
      if (reference===undefined && quote && entry.status==="success" && supports(quote)) {
        const parts=clauses(actor.text);
        if(parts.length===2 && /^(inspect|examine)\b/i.test(parts[1])) {
          const excerpt=quote;
          const containing=paragraphs.filter(line=>line.startsWith(excerpt));
          const [full]=containing;
          if(containing.length===1 && full.length<=400 && full.startsWith(`${actor.name} `) &&
              !actors.some(other=>other!==actor && actorMention(full,other.name)) &&
              !nonEvent(full) && !thwarted(full) && parts.every(part=>completedIntent(part,full,actor.name)))
            quote=full;
        }
      }
      if (reference === undefined && quote && !supports(quote)) {
        // Dialogue often omits the speaker or object named in the lead-in.
        // Widen only a verbatim excerpt in one uniquely attributable paragraph.
        const excerpt = quote;
        const containing = paragraphs.filter(line => line.includes(excerpt));
        if (containing.length === 1 && containing[0].length <= 400 && supports(containing[0]) &&
            (!actors.some(other => other !== actor && actorMention(containing[0], other.name)) ||
             entry.status === "deferred" && command(containing[0]).startsWith(`${command(actor.name)} `)))
          quote = containing[0];
      } else if (reference !== undefined && (!quote || !supports(quote))) {
        const candidates = paragraphs.filter(supports);
        if (candidates.length === 1) quote = candidates[0];
        else {
          reject?.(`No unique spoken paragraph supports action ${entry.action}. Name its actor and object or cite a shorter verbatim result.`);
          return;
        }
      }
    }
    if (!quote || quote.length > 400) {
      reject?.(`Use an existing paragraph (0 to ${paragraphs.length - 1}) under 400 characters or cite a shorter verbatim result.`);
      return;
    }
    outcomes.push({ ...entry, quote });
  }
  // Two identical questions can have one audible reply. Require both
  // speakers as the grammatical subject, not just a mention in the answer.
  const speaker=actors.length===2 && approachedSpeaker(actors[0].text);
  if (actors.length===2 && outcomes.length===2 && outcomes[0].action!==outcomes[1].action &&
      outcomes.every(o=>o.action<2 && !o.together && o.status==="resolved" && o.quote===outcomes[0].quote) &&
      actors[0].text===actors[1].text && (speaker || /^ask [\p{L} ’'-]+[.?]?$/iu.test(actors[0].text) &&
      !/\b(?:and|then|while|if|privately|alone)\b/i.test(actors[0].text))) {
    const [a,b]=actors.map(actor=>command(actor.name));
    const request=command(actors[0].text);
    const line=outcomes[0].quote;
    const reply=speaker ? line.split(/(?<=[.!?])\s+/)[1]?.match(/^(\p{L}+) (?:says|answers|replies)\W+[“"][^“”"]{8,}[”"]/iu) : undefined;
    if (a && b && a!==b && [a+" and "+b,b+" and "+a].some(pair=>command(line.split(/[.!?]/)[0])===`${pair} ${request}`) &&
        (speaker ? reply?.[1]===speaker : /\b(?:says|answers|replies)\W+[“"][^“”"]{8,}[”"]/i.test(line)))
      for (const outcome of outcomes) outcome.together=[0,1];
  }
  const parsed = storyUpdateSchema.safeParse(references ? { ...rest, outcomes } : rest);
  if (!parsed.success) reject?.(`Invalid citation in ${parsed.error.issues[0].path.join(".")}. Use paragraph indices 0 to ${paragraphs.length - 1} or a short verbatim excerpt.`);
  return parsed.data;
}

export function viewpoint(plan: CampaignPlan | null, areaId: string | null, party: Character[], scene?: PartyScenes[number]) {
  const matches=scene && plan?.areas.filter(area=>keyOf(area.name)===keyOf(scene.location));
  return {
    areaId: scene ? (matches?.length===1 ? matches[0].id : null) : areaId,
    location: (scene?.location ?? plan?.areas.find(({ id }) => id === areaId)?.name ?? "Current scene").slice(0, 400),
    witnesses: scene?.playerIds ?? party.flatMap(({ playerId }) => playerId ? [playerId] : []),
  };
}
type View = { location: string; witnesses: string[]; areaId?: string | null };
// A visible role in the opening need not be the named specialist assigned
// elsewhere. Keep the actual sighting, not an inferred identity or expertise.
export function rememberOpening(plan:CampaignPlan,memory:NarrativeMemory,scene:string,witnesses:string[],world="") {
  if (plan.length!=="one-off" || !witnesses.length) return;
  // Retain public prose separately from current presence and physical state.
  // Keep complete paragraphs only; a truncated quote can reverse a claim.
  const paragraphs=scene.split(/\n+/).map(p=>p.trim()).filter(p=>p && !/^\*\*.*\*\*$/.test(p));
  let text="";
  for (const paragraph of paragraphs.reverse()) {
    const candidate=text ? `${paragraph}\n${text}` : paragraph;
    if (candidate.length>2400) break;
    text=candidate;
  }
  if (text) memory.openingAccount={text,witnesses:[...witnesses]};
  // Bind a request for local help only to a community the opening explicitly
  // locates here. Never search the private plot for a matching place name.
  const places=new Set(Array.from(world.matchAll(/\b(?:town|city|village|settlement|community) of (\p{Lu}[\p{L}-]+)(?=[,.'’ ]|$)/gu),
    m=>m[1]).filter(name=>name.length<=80 && scene.includes(name) && words(scene).includes(name.toLowerCase())));
  if (places.size===1) memory.openingCommunity={name:[...places][0],witnesses};
  const roles=new Set(plan.npcs.filter(n=>n.areaId!==plan.openingAreaId)
    .flatMap(n=>words(n.role)));
  const seen=scene.split(/(?<=[.!?])\s+|\n+/).flatMap(quote=>{
    const role=quote.match(/^(?:a|an|the) ([\p{L}-]+) (?:near|beside|by|at|behind|inside|in front of) [\p{L} ’'-]+ (?:sets|holds|puts|watches|waits|speaks|asks|nods|waves|stands|sits)\b/iu)?.[1].toLowerCase();
    if (!role || role.length>80 || !roles.has(role) || quote.length>400 || /\b(?:if|leaves|departs|vanishes|disappears|exits)\b/i.test(quote)) return [];
    return [{role,quote,witnesses}];
  });
  if (seen.length) memory.openingWitnesses=seen.slice(0,8);
}

export function openingContacts(plan:CampaignPlan,memory:NarrativeMemory|undefined,view:View,intent:string) {
  if (view.areaId!==plan.openingAreaId || !view.witnesses.length) return [];
  return memory?.openingWitnesses?.filter(w=>view.witnesses.every(id=>w.witnesses.includes(id)) &&
    !superseded(memory,w.quote) && new RegExp(`\\b(?:ask|question|approach|speak to|talk to|find|look for) (?:the )?(?:nearby )?${w.role}\\b`,"i").test(intent)) ?? [];
}
type Scene = NarrativeMemory["scenes"][number];
type Puzzle = NarrativeMemory["puzzles"][number];

const sameGroup = (a: string[], b: string[]) => a.length === b.length && a.every((id) => b.includes(id));
const samePlace = (a: View, b: View) => a.areaId!==undefined && b.areaId!==undefined && (a.areaId || b.areaId)
  ? a.areaId===b.areaId : a.location.trim().toLowerCase()===b.location.trim().toLowerCase();
const recent = (lines: string[], line: string | undefined, limit: number) =>
  line ? [...lines.filter((prior) => prior !== line), line].slice(-limit) : lines;

/** Check the complete draft as well as its excerpts: a short citation can omit "but it jams". */
export function consistencyError(update: StoryUpdate, spoken: string, plan: CampaignPlan | null,
  memory: NarrativeMemory | undefined, intents: string[], party: Character[], actorIds: (string | undefined)[] = [], view?:View,
  proof?:InspectionProof) {
  const mentions = (line: string, subject: string) => ` ${command(line)} `.includes(` ${command(subject)} `);
  const localArea=plan?.prepared && plan.areas.find(a=>a.id===view?.areaId);
  if(localArea?.observations && view) {
    const graph=observationGraph(localArea,memory,view.witnesses);
    for(const o of localArea.observations) {
      if(o.requiresFact && !graph.unlocked(o) && spoken.includes(o.finding))
        return "That finding requires an earlier discovery. Describe only the available evidence.";
    }
  }
  // A closing quotation can end the previous actor's paragraph. Keep the
  // next actor's physical result attached to its own citation.
  const sentences = spoken.split(/(?<=[.!?][”"]?)\s+/);
  const claims = [spoken,update.fact,update.goal,update.danger,update.deduction,update.callback?.quote,
    update.milestone?.quote,update.journal?.text,update.puzzle?.quote,
    ...update.knowledge?.map(f=>f.fact) ?? [],
    ...[...update.world ?? [],...update.npcs ?? [],...update.developments ?? [],
      ...update.complete ?? [],...update.settled ?? []].map(f=>f.quote)];
  for (const [i,intent] of intents.entries()) {
    // The condition in an authored price describes when it falls due.
    // The transition validator checks the exact request and price together.
    if (update.puzzle?.kind === "bypassed" && update.outcomes?.some(o => o.action === i &&
        o.quote.includes(update.puzzle!.quote))) continue;
    const hero = party.find(h => h.playerId && h.playerId === actorIds[i]);
    const deferred = update.outcomes?.some(o => o.action === i && ["deferred","blocked","denied","abandoned"].includes(o.status));
    if (hero && claims.some(line => line && executesUnconfirmed(intent,line,characterNarrationName(hero,party),deferred)))
      return "Answer the question or clarify the condition without executing the unconfirmed action.";
  }
  // A narrator cannot bypass the objective gate by omitting the outcome,
  // marking it deferred, or attaching the result to a different action.
  if (!memory?.finale && intents.length) {
    const objectives = plan?.mainStory.climax?.routes?.flatMap(r => r.objective ? [r.objective] : []) ?? [];
    for (const objective of objectives) {
      if (!sentences.some(s => command(s) === command(objective.result))) continue;
      const earned = update.outcomes?.some(o => {
        if (!intents[o.action] || !["resolved","success"].includes(o.status)) return false;
        const hero = party.find(h => h.playerId && h.playerId === actorIds[o.action]);
        return objectives.some(other => other.result === objective.result &&
          causalResult(intents[o.action],o.quote,other,hero && characterNarrationName(hero,party)));
      });
      if (!earned) return "That result is not confirmed. Omit it until an authorized action causes it.";
    }
  }
  // A viewpoint character is not the subject of an observed NPC's action.
  // Retain coordinated verbs ("Ada bends down and pockets ...").
  const acts = (prefix:string,name:string) => {
    const line = ` ${words(prefix).join(" ")} `;
    const actor = ` ${words(name).join(" ")} `;
    const start = line.lastIndexOf(actor);
    if (start < 0) return false;
    const after = line.slice(start + actor.length);
    if (/\b(?:and|then) $/.test(after)) return true;
    return !after.trim() || after.trim().split(" ").every(w => /^(?:also|now|finally|directly|immediately|\p{L}+ly)$/u.test(w));
  };
  const gift=sharedServing(intents);
  let sharedLine:string|undefined;
  if (gift && update.outcomes?.some(o=>["resolved","success","partial"].includes(o.status))) {
    const line=plan && view && requestedServing(plan,memory,view,gift,party,actorIds);
    if (!line || spoken!==line || update.outcomes.length!==2 || update.outcomes.some(o=>o.status!=="resolved" ||
          o.quote!==line || o.together?.length!==2 || !o.together.includes(0) || !o.together.includes(1)))
      return gift.shares ? "Require two witnessed gatherings and one joint handoff. Otherwise clarify who holds each share." :
        "A shared serving needs one witnessed request and one joint handoff. Otherwise clarify the source or recipient.";
    sharedLine=line;
  }
  for (const entry of update.outcomes ?? []) {
    const intent = intents[entry.action];
    if (!intent) continue;
    if (entry.status === "abandoned" && !/^(?:i |we )?(?:cancel|abandon|withdraw|stop|drop|give up)\b/i.test(intent))
      return "Only an explicit withdrawal abandons an action.";
    const partialTransfer = entry.status === "partial" && clauses(intent).length > 1 && transfer(intent);
    if (!partialTransfer && !["resolved","success"].includes(entry.status)) continue;
    const evidence = sentences.filter(s => s.includes(entry.quote) || entry.quote.includes(s)).join(" ");
    if (!inspectionResult(intent,entry.quote) && !update.puzzle && !proof?.(entry,intent,actorIds[entry.action]))
      return `For action ${entry.action}, cite a sentence naming the hero and inspected object: “[Hero] examines [object] and finds [specific observable detail].” Use an established finding, not scenery or another hero's result. If none is available, explain the limitation.`;
    const route = plan?.mainStory.climax?.routes?.find(r => r.objective && objectiveCommand(intent,r.objective));
    if (!route && !memory?.finale && plan?.mainStory.climax?.routes?.some(({ objective }) =>
      objective?.commands.some(c => command(intent).startsWith(`${command(c)} `)) &&
      sentences.some(s => !thwarted(s) && ` ${words(s).join(" ")} `.includes(` ${words(objective.result).join(" ")} `))))
      return "That extended command is not confirmed. Ask for the exact objective command before narrating its result.";
    const hero = party.find(h => h.playerId && h.playerId === actorIds[entry.action]);
    const actor = hero && characterNarrationName(hero, party);
    const request = transfer(intent);
    const tool=memory && namedTool(memory,party,intent);
    if (tool && tool.holderId!==hero?.id)
      return "The hero must receive the named tool before using it. Leave the attempt open and ask for a handoff.";
    if (actor && request?.mode==="use" && view) {
      const label=custodyLabel(memory,request.item);
      const items=memory?.custody?.filter(c=>c.item===label);
      if (items?.length && items.every(c=>c.areaId && c.areaId!==view.areaId))
        return "This item is elsewhere. Bring it here before using it.";
    }
    if ((route || request && request.mode !== "use" || plan?.preparation?.branches?.some(b => matchesAction(intent,b.commands))) &&
        !assertedEvidence(spoken,entry.quote))
      return "Cite the full, unique sentence stating the completed operation, including its context. Do not cite a prediction or a fragment.";
    const steadyReading=entry.together && entry.quote===spoken.trim() &&
      proof?.(entry,intent,actorIds[entry.action],"steadyToRead");
    if (actor && request && request.mode !== "use" && !sharedLine && !steadyReading) {
      if (request.verb==="lend" && intents.length===1 && plan?.length==="one-off" && memory && view?.areaId && hero?.playerId &&
          (equipmentOffer(memory,party,hero.playerId,intent,view.witnesses,plan,view.areaId) ||
            memory.custody?.some(c=>c.item===request.item && c.permission?.loanActionId)))
        return "Offer the loan and wait for the recipient to accept before moving the equipment.";
      const event = transferEvidence(memory,actor,intent,entry.quote);
      if (!event) return "Show the acting hero actually completing the requested transfer, with the correct item, source and recipient. Otherwise record the obstacle.";
      const {holder,owner} = event;
      const clue=plan?.areas.flatMap(a=>a.observations??[]).find(o=>o.keepsake?.item===event.item)?.keepsake;
      if(clue && plan) {
        const recipient=plan.npcs[clue.recipient];
        if((!event.prior || recipient && holder===command(recipient.name)) &&
            (!memory || !view?.areaId || !hero || !keepsakeAction(plan,memory,view.areaId,view.witnesses,hero.id,intent)))
          return "Discover and collect the item at its source first. Only its holder can deliver it after speaking with the recipient here.";
        if(event.prior && request.mode==="handoff" && event.prior.holderId!==hero?.id)
          return "Only the current holder may hand over that discovery.";
      }
      if (event.prior?.areaId && view && event.prior.areaId!==view.areaId)
        return "This item has not reached the current location. Establish transport before transferring it.";
      if (/\b(?:puts?|places?) it (?:right )?back\b/i.test(entry.quote))
        return "Do not record possession when the item was put back.";
      for (const sentence of sentences) {
        const [prop,title] = command(sentence).split(/ (?:belongs to|is owned by) /);
        if ((prop === request.item || prop === event.item) && title && title !== owner)
          return "Only name the owner established by the transfer or saved custody.";
        const [item,retained] = command(sentence).split(/ (?:stays|remains) with /);
        if ((item === request.item || item === event.item) && retained && retained !== holder)
          return "The stated holder contradicts the handoff. Describe one final holder.";
      }
      const source = party.find(h => h !== hero &&
        [command(characterNarrationName(h,party)),command(h.name)].some(name => name === event.observed.from ||
          name === request.from || event.observed.from && entry.quote.split(/\bfrom\b/i).slice(1)
            .some(source => ` ${command(source.split(/[.!?]/)[0])} `.includes(` ${name} s `)) ||
          event.observed.item.startsWith(`${name} s `)));
      if (event.observed.from && party.some(h => h !== hero && command(h.name).startsWith(`${event.observed.from} `)) && !source)
        return "The source is ambiguous. Use the full name before moving the item.";
      const permission=view && permissionFor(memory,actor,intent,view.location,view.witnesses,party,hero?.playerId ?? undefined);
      if (event.prior?.permission?.loanActionId && permission!==event.prior && event.prior.holderId!==hero?.id)
        return "The loan requires acceptance by the named recipient in the same scene.";
      if (source && (!permission || permission!==event.prior) && !intents.some((other,i) => actorIds[i] === source.playerId &&
          reciprocal(other,intent,characterNarrationName(source,party),actor) &&
          update.outcomes?.some(o => o.action === i && ["success","resolved"].includes(o.status))))
        return "The other hero must authorize the handoff first. Leave the item with its holder.";
    }
    if (partialTransfer) continue;
    // Require a self-contained operation and its prepared consequence. An
    // excerpt cannot detach a fictional outcome from surrounding narration.
    // A finale is a closed set of witnessed outcomes. In a shared turn a
    // second actor may have a result, but no uncited framing or retractions.
    if (route?.objective) {
      const passages = (update.outcomes ?? []).map(o => o.quote).sort((a,b) => spoken.indexOf(a)-spoken.indexOf(b));
      if (passages.join(" ") !== spoken || update.outcomes?.some(o => {
        if (o === entry) return false;
        const other = party.find(h => h.playerId && h.playerId === actorIds[o.action]);
        return !other || other === hero || !actorMention(o.quote,characterNarrationName(other,party)) ||
          /[.!?;]\s*\S/.test(o.quote) ||
          /\b(?:none of (?:this|that)|never (?:happened|reached|moved)|still untouched|only a dream|imagined|rehearsal|didn['’]t happen|not real)\b/i.test(o.quote);
      }))
        return "Use only the exact objective event and one separate, consistent outcome for each other actor.";
    }
    if (route?.objective && (
        !causalResult(intent, entry.quote, route.objective, actor) ||
        sentences.some(s => s.includes(entry.quote.split(/[.!?]/)[0]) && /\b(?:before|dream|imagine|vision|pretend|unless)\b/i.test(s)) ||
        thwarted(evidence) || sentences.some(s => thwarted(s) && subjectMatch(intent, s))))
      return "Use blocked or denied for an ineffective command. For a realized objective include its exact result in the same outcome paragraph.";
    const branch = plan?.preparation?.branches?.find(b => matchesAction(intent,b.commands));
    // An exact engine-bound check can yield a separate sentence whose
    // subject differs from the inspected object (e.g. a reflection).
    const verifiedCheck=entry.status==="success" && proof?.(entry,intent,actorIds[entry.action]);
    if (branch && actor && !verifiedCheck && !/^(ask|persuade|negotiate|bargain|offer)$/.test(interpret(intent).verb) &&
        !completedIntent(intent,entry.quote,actor)) return "Quote the acting hero completing the branch, or mark the attempt unfinished.";
    if (branch && thwarted(evidence)) return "A refusal or setback is not a completed branch. Use denied, blocked or failure.";
    if (entry.status === "success" && checkSetback(intent,evidence)) return "Success contradicts the stated setback.";
  }
  // Check each verb separately: "takes a seat and pockets the ring" is still
  // a transfer. Seating is contextual, not an exemption for furniture.
  function* transfers(sentence: string, name: string, playerId?: string | null) {
    if (sentence===sharedLine) return;
    const line = sentence.replace(/“[^”]*”|"[^"]*"/g, " ")
      .replace(/\bslips? ([^.,;!?]+?) into (?:his|her|their|a|the) (?:pocket|bag|pack)\b/gi,"pockets $1");
    for (const match of line.matchAll(/\b(pockets?|collects?|takes?|receives?|grabs?|keeps?|hands? over|hands?|gives?|owns?|transfers?|borrows?|passes|delivers?|accepts?|retrieves?|picks? up|sells?|lends?|buys?|returns?(?= [^.,;!?]+ to ))\s+/gi)) {
      const prefix = line.slice(0,match.index).trim();
      if (match[1].toLowerCase()==="grabs" && command(prefix)===command(name) &&
          intents.some((intent,i)=>actorIds[i]===playerId && witnessedInterception(intent,name,line) &&
            update.outcomes?.some(o=>o.action===i && ["resolved","success"].includes(o.status) && o.quote.includes(line)))) continue;
      if (match[1]==="take" && intents.some((text,i)=>{
        const grant=permissionRequest(text);
        return grant && grant.recipient===command(name) && update.outcomes?.some(o=>o.action===i &&
          o.quote===sentence && o.status==="resolved" && command(prefix).endsWith(` lets ${grant.recipient}`));
      })) continue;
      if (!acts(prefix,name) || /\b(?:may|would|could|might|can|to|cannot|never|not|will|won['’]t|doesn['’]t)$/i.test(prefix)) continue;
      const object = line.slice(match.index+match[0].length).split(/\s+(?:and|then|but|while|as)\s+|[;,.!?]/i)[0].trim();
      if (nonPossessive(match[1].trim().toLowerCase(),command(object))) continue;
      if (/^takes?$/i.test(match[1]) && takingRoute(interpret(`take ${object}`))) continue;
      if (!object || /^(?:an? |the )?(?:look|step|moment|breath|time|turn|lead|shelter|cover|hold|care|chance|arm|hand|warning|nod|answer|directions?|notice|watch|pace|distance|place|word|reply|response|news|advice|footing|balance|way)\b/i.test(object)) continue;
      if (/^takes?$/i.test(match[1]) && (/^(?:a |the )?seat\b/i.test(object) ||
          /^(?:[\p{L}'’-]+ ){0,4}(?:stool|chair|bench|seat)(?: (?:beside|by|near|next to|at) .+)?$/iu.test(object) &&
          !/\b(?:away|home|from|along|off|out|with (?:him|her|them))\b/i.test(object) &&
          intents.some((t,i) => (!actorIds.length || actorIds[i] === playerId) &&
            /^(?:sit|take seat)\b/.test(command(t)) && !interpret(t).excluded && !interpret(t).condition))) continue;
      if (/^(?:accepts?|gives?|takes?|keeps?)$/i.test(match[1]) && /^(?:the |an? |his |her |their )?(?:cost|consequence|offer|deal|risk|terms|promise|silence|voice|permission|agreement|distance|guard|eyes|attention|focus|shape|effect|action|damage|stock|note of|place|aim|responsibility)\b/i.test(object)) continue;
      if (/^hands?$/i.test(match[1]) && /^(?:rest|are|on|at|over|tremble|move|shake)\b/i.test(object)) continue;
      if (/^(?:takes?|gives?)$/i.test(match[1]) &&
          /^(?:the |a )?(?:[\p{L}]+['’]s )?(?:steadying |helping |outstretched )?(?:hand|arm)(?: |$)/iu.test(object) &&
          intents.some((t,i) => (!actorIds.length || actorIds[i] === playerId) && /\b(help|assist|aid|guide|support)\b/i.test(t))) continue;
      const observed = narratedTransfer(match[1],object);
      const antecedent = command(prefix).match(/\b(?:unties|unlocks|releases|unfastens) ([\p{L} ]+) and$/u);
      if (observed?.item === "it" && antecedent && /^possession of it$/i.test(object)) observed.item = antecedent[1];
      yield {object, observed};
    }
  }
  // An explicit first transfer can finish before a second action. Only the
  // first clause supplies an object; it never authorizes a second transfer.
  const transfersRequested = intents.map(intent => {
    const handoff=openingHandoff(intent);
    if(handoff) return interpret(handoff.action);
    const promised=promisedCollection(intent);
    if (promised) return interpret(promised.collection);
    const parsed = interpret(intent);
    // A joint task may have its own conjunction ("help gather and sort").
    // Only the initial pickup can authorize custody, never the help clause.
    const parts=clauses(intent);
    if (parts.length===2 && /^help\b/i.test(parts[1]) && transfer(parts[0])?.mode==="possession" &&
        !parsed.condition && !parsed.excluded && !/[?;"“”]|\b(?:or|then)\b/i.test(parts[1]))
      return interpret(parts[0]);
    const pair = intent.match(/^([^.!?;]+?)\s+and\s+(?:then\s+)?(?:ask|tell|thank|explain|brace|secure|use|inspect|examine|light|open|close|carry|help|place|set|tie|attach|fit|repair)\s+(.+)$/i);
    return pair && !parsed.condition && !parsed.excluded && !/[?;"“”]|\b(?:and|then)\b/i.test(pair[2])
      ? interpret(pair[1]) : parsed;
  });
  const transferRecorded = (i:number,object:string) => update.outcomes?.some(o => o.action === i &&
    (["success","resolved"].includes(o.status) || o.status === "partial" && actorIds[i] &&
      transfersRequested[i].object !== interpret(intents[i]).object &&
      party.some(h => h.playerId === actorIds[i] &&
        [...transfers(o.quote,characterNarrationName(h,party),h.playerId)].some(t => t.object === object))));
  // A missing world note must not let narrated transfers bypass authorization.
  if (intents.length && sentences.some(s => /^(?:she|he|they) (?:also |then |quietly )?(?:pockets?|grabs?|collects?|steals?|picks? up|hands? over)\s+/i.test(s.trim())))
    return "Name the acting hero in the transfer sentence so it can be checked against their action.";
  for (const hero of party) {
    const name = characterNarrationName(hero,party);
    for (const sentence of sentences) {
      const received = receivedFrom(sentence,name);
      if (!received || party.some(h => command(characterNarrationName(h,party)) === received.from)) continue;
      if (!intents.some((intent,i) => (!actorIds.length || actorIds[i] === hero.playerId) &&
          permitsTransfer(intent,received,name,memory) &&
          update.outcomes?.some(o => o.action === i && ["success","resolved"].includes(o.status) &&
            transferEvidence(memory,name,intent,o.quote)?.observed.item === received.item)))
        return "Show the item being offered, not handed over, until the recipient chooses to collect it.";
    }
    for (const line of sentences) for (const {object,observed} of transfers(line,name,hero.playerId)) {
      if (/\b(?:refusal|without permission|against .{1,40} will)\b/i.test(line))
        return "Resolve the disputed transfer before narrating possession.";
      const authorized = transfersRequested.some((intent,i) => (!actorIds.length || actorIds[i] === hero.playerId) &&
        !intent.clarify && permitsTransfer(intents[i],observed,name,memory) &&
        transferRecorded(i,object));
      if (!authorized)
        return "A change of possession requires the acting hero's authorized handoff or collection. Replace the draft: show only the person's response or the item made available. Keep the item with its holder. Ask the acting hero to choose the handoff.";
    }
  }
  const writes = new Set<string>();
  for (const item of update.world ?? []) {
    const subject = keyOf(item.subject);
    if (writes.has(subject) || superseded(memory, item.quote)) return "Record a single current state per subject; do not restore obsolete reports.";
    writes.add(subject);
    const object = subject.replace(/ (owner|location|state|possession)$/, "");
    if (/\b(?:owner|ownership|possession|holder|custody)$/.test(subject) || /\b(?:belongs? to|owned by)\b/i.test(item.quote)) {
      return "Ownership is recorded by the transfer itself. Omit the separate ownership fact.";
    }
    if (party.some(h => item.quote.split(/(?<=[.!?])\s+/).some(line =>
        !transfers(line,characterNarrationName(h,party),h.playerId).next().done)) && !intents.some((t,i) => !transfersRequested[i].clarify &&
          (!actorIds.length || party.some(h => h.playerId === actorIds[i] && actorMention(item.quote, characterNarrationName(h, party)))) &&
          !update.outcomes?.some(e => e.action === i && !["resolved","success","partial"].includes(e.status)) &&
          transfer(t) &&
          (mentions(t, object) || subjectMatch(t, item.quote))))
      return "A change of possession requires an authorized handoff or collection.";
  }
  const opposites = [[/\b(?:locked|closed|shut|barred)\b/i, /\b(?:open|unlocked)\b/i, /^(open|unlock|unbar|force|break|pull)$/],
    [/\b(?:broken|shattered|destroyed|damaged)\b/i, /\b(?:intact|repaired|whole|undamaged)\b/i, /^(repair|restore|mend|fix)$/],
    [/\b(?:open|unlocked)\b/i, /\b(?:locked|shut|closed)\b/i, /^(lock|shut|close|bar|seal)$/]] as const;
  for (const fact of memory?.world ?? []) {
    const subject = fact.subject.replace(/ (state|location)$/i, "");
    if (!mentions(spoken, subject)) continue;
    for (const [old, now, allowed] of opposites) {
      if (!old.test(fact.quote) || now.test(fact.quote)) continue;
      const changed = sentences.some(s => mentions(s, subject) && now.test(s) && !thwarted(s) &&
        /\b(?:is|stands|lies|remains|now|looks|appears)\b/i.test(s));
      if (changed && !(update.puzzle && mentions(update.puzzle.quote, subject)) &&
          !intents.some((t,i) => allowed.test(interpret(t).verb) && !interpret(t).clarify && mentions(t, subject) &&
            update.outcomes?.some(o => o.action === i && ["resolved","success"].includes(o.status))))
        return "The object changed without a cause. Respect its recorded state.";
    }
  }
  for (const note of update.npcs ?? []) {
    const prior = memory?.relationships?.find(n => n.npc === note.npc && ["availability","location"].includes(n.facet));
    if (prior && /\b(dead|deceased|absent|departed|unavailable)\b/i.test(prior.quote) &&
        !["location","availability"].includes(note.facet) && !update.npcs?.some(n => n.npc === note.npc &&
          ["availability","location"].includes(n.facet) && /\b(returns?|revived|arrives?|back)\b/i.test(n.quote)))
      return "An unavailable person cannot act here without an established return.";
  }
  return null;
}

type SavedAction = NonNullable<NarrativeMemory["actions"]>[number];

/** A prose note may only finish ordinary work in its original scene. Rolls,
 * transfers, mechanisms and objectives require their dedicated adjudication. */
export function canFinishByNote(a:SavedAction,plan:CampaignPlan|null,view:View,party:Character[]) {
  const hero = party.find(h => h.playerId === a.playerId);
  if (!hero || hero.hp <= 0 || hero.supplies?.contactMadness || !view.witnesses.includes(a.playerId) ||
      a.location !== view.location || !openAction(a) || a.status === "pending" || a.conflict || a.check ||
      a.status === "awaiting-roll" || a.status === "pending-effect" ||
      a.witnesses && !view.witnesses.every(id => a.witnesses!.includes(id))) return false;
  const parts = a.steps?.length ? a.steps.filter(s => !s.done).map(s => s.text) : clauses(a.intent);
  return parts.length > 0 && !parts.some(part => transfer(part) || isControlRequest(plan,view.areaId,part) ||
    plan?.mainStory.climax?.routes?.some(r => r.objective && objectiveCommand(part,r.objective)));
}

// Removing two choices gives away a three-way deduction even in a leading question.
function eliminatesPair(text:string) {
  // "Rules out flame on the left, while the log assigns stone to the
  // right" reports two facts. Only match the object of the elimination.
  for(const match of text.matchAll(/\b(?:rule[sd]? out|eliminates?|exclude[sd]?|can cross off)\s+/gi)) {
    const object=text.slice(match.index+match[0].length);
    if(/^(?:those|these|both) (?:sockets|positions|options|choices)\b/i.test(object)) return true;
    const pair=object.match(/^(?:both )?(?:the )?(left|middle|right)(?: socket)?,? and (?:the )?(left|middle|right)\b/i);
    if(pair && pair[1].toLowerCase()!==pair[2].toLowerCase()) return true;
  }
  return false;
}

/** Never single out a solution in a handoff. A menu listing every possible
 * position is neutral; a lone recommended answer isn't. */
export function puzzlePromptError(plan:CampaignPlan|null|undefined,area:string|null|undefined,
  memory:NarrativeMemory|undefined,resolved:number[],question:string,suggestions:string[],update?:StoryUpdate) {
  if (plan?.length!=="one-off" || !area) return;
  for (const [index,p] of (plan.preparation?.puzzles ?? []).entries()) {
    const saved=memory?.mechanisms?.find(m=>m.index===index);
    const event=update?.puzzle?.index===index ? update.puzzle : undefined;
    if (p.areaId!==area || resolved.includes(index) || saved?.outcome || saved?.locked ||
        event && ["solved","bypassed"].includes(event.kind)) continue;
    const at=(saved?.completedSteps ?? 0)+(event?.steps?.length ?? 0);
    const moves=p.mechanics?.moves?.filter(m=>m.at===at && m.effect!=="bypass") ?? [];
    const answer=moves.find(m=>m.effect==="advance");
    if (!answer) continue;
    if (p.mechanics?.socketBoard && p.writtenSources?.length===2 && [question,...suggestions].some(eliminatesPair))
      return "Ask what the clues tell the players without eliminating options.";
    // Preview and advance can have different verbs for equivalent positions.
    // Compare the entire set of controls, not just the winning verb.
    if (p.mechanics?.socketBoard || !at && p.mechanics?.keyBank) {
      const positions=["left","middle","right"];
      const menu=command([question,...suggestions].join(" "));
      const named=positions.filter(side=>new RegExp(`\\b${side} (?:spring |exposed )?(?:socket|key|pin)\\b`).test(menu));
      if (named.length && named.length<positions.length &&
          !/\bleft (?:or |and )?middle (?:or |and )?right\b/.test(menu))
        return "Ask the players which option they choose. Do not recommend a specific position.";
    }
    const label=command(answer.action);
    // A listening test can single out the last note even before the first
    // has been played. Check each instrument separately, independent of key.
    if (/^(?:ring (?:low|middle|high) bell|strike (?:low|middle|high) gong)$/.test(label)) {
      const options=[question,...suggestions].map(command);
      for(const instrument of ["bell","gong"]) {
        const offered=["low","middle","high"].filter(pitch=>options.some(option=>
          new RegExp(`\\b(?:test|ring|strike|play|sound) ${pitch}(?: (?:pitch|note)(?: on)?)? ${instrument}\\b`).test(option)));
        if(offered.length && offered.length<3)
          return "Offer all three pitches for that instrument or ask which pitch to try without suggesting one.";
      }
    }
    if (/^follow (left|middle|right) path$/.test(label)) {
      const options=[question,...suggestions].map(command);
      const offers=options.filter(s=>/\b(?:take|follow|traverse|walk along|cross on|commit to)\b/.test(s));
      const sides=["left","middle","right"].filter(side=>offers.some(s=>
        new RegExp(`\\b${side} (?:hand )?(?:(?:screened|tiled|tile) )?(?:path|trail)\\b`).test(s)));
      if (sides.length && sides.length<3 && !offers.some(s=>/\bleft (?:or |and )?middle (?:or |and )?right\b/.test(s)))
        return "Ask which path the players choose without recommending a specific direction.";
    }
    const alternatives=moves.map(m=>command(m.action)).filter(s=>s.split(" ")[0]===label.split(" ")[0]);
    if (alternatives.length<2 || label.split(" ").length<2) continue;
    const menu=` ${[question,...suggestions].map(command).join(" | ")} `;
    const offers=(s:string)=>menu.includes(` ${s} `);
    if (alternatives.some(offers) && !alternatives.every(offers))
      return "Ask the players which option they choose. Do not recommend a specific position.";
  }
}

export function priorReadings(plan:CampaignPlan,memory:NarrativeMemory|undefined,view:View,intent:string) {
  if (!view.areaId || !view.witnesses.length) return [];
  const request=` ${command(intent)} `;
  return memory?.puzzles.flatMap(p=>{
    const station=plan.preparation?.puzzles[p.index];
    if (!station || station.areaId!==view.areaId || !p.witnesses.length) return [];
    return p.clues.flatMap(quote=>{
      if (superseded(memory,quote)) return [];
      const sources=station.writtenSources?.map(command).filter(s=>s && request.includes(` ${s} `) &&
        ` ${command(quote)} `.includes(` ${s} `));
      return sources?.length ? [{sources,quote}] : [];
    });
  }) ?? [];
}

// A speaker's inability to lift something is not a world rule. Require
// an explicit fixed object at its prepared site plus public evidence there.
function misplacedFixture(plan:CampaignPlan,memory:NarrativeMemory,view:View,spoken:string) {
  if(!view.areaId || !view.witnesses.length || plan.length!=="one-off") return false;
  const scene=spoken.replace(/“[^”]*”|"[^"]*"/g," ").split(/(?<=[.!?])\s+/);
  for(const area of plan.areas) {
    if(area.id===view.areaId || !area.geography?.objects) continue;
    for(const match of (area.discovery ?? "").matchAll(/(?:^|[.;] )(?:(?:lifting|moving) the (\p{L}+) shows it will not move|the (\p{L}+) (?:cannot be moved|is immovable))(?=[.;]|$)/giu)) {
      const item=(match[1] ?? match[2]).toLowerCase();
      const listed=(a:typeof area)=>a.geography?.objects.split(/[,;.]/).some(s=>command(s.trim())===item);
      if(!listed(area) || plan.areas.some(a=>a!==area && listed(a)) ||
          memory.custody?.some(c=>c.item.split(" ").includes(item)) ||
          memory.world?.some(f=>command(f.subject).split(" ").includes(item)) ||
          !memory.ledger?.some(e=>e.areaId===area.id && view.witnesses.every(id=>e.witnesses.includes(id)) &&
            ` ${command(e.quote)} `.includes(` ${item} `) && !superseded(memory,e.quote))) continue;
      const held=new RegExp(`\\b(?:holds?(?: out)?|takes?|carries|hands?(?: over)?|lifts?) the (?:\\p{L}+ )?${item}(?=[.,!]| (?:to|from|and|for|in|into|out|over)\\b|$)`,"iu");
      const here=new RegExp(`^the (?:\\p{L}+ )?${item} (?:is here|(?:is|rests|sits) beside (?:you|the \\p{L}+ here))\\b`,"iu");
      if(scene.some(s=>{
        const at=s.search(held);
        if(/\b(?:if|unless|could|might|would|cannot|not|never|tries)\b/i.test(s)) return false;
        return here.test(s) || at>=0 && !/\b(?:asks?|says?|remembers?|recalls?|tells?|wonders?|can|to)\b/i.test(s.slice(0,at));
      })) return true;
    }
  }
  return false;
}

export function checkStoryUpdate(update: StoryUpdate, text: string, plan: CampaignPlan | null,
  memory: NarrativeMemory | undefined, view: View, resolved: number[], party: Character[] = [], intents: string[] = [],
  actorIds: (string | undefined)[] = [], proof?:InspectionProof) {
  const { callback, puzzle } = update;
  const spoken = storyNarration(text).join(" ");
  if(plan && memory && misplacedFixture(plan,memory,view,spoken))
    return "Keep the fixed object at its recorded site. The party can discuss it here but cannot hold or hand it over.";
  if (plan && unavailableCover(plan,view.areaId,memory,view.witnesses,spoken))
    return "That cover requires a witnessed solve. Describe the current approach without granting it.";
  if (update.groupTravel && (plan?.length!=="one-off" || !view.areaId || intents.length!==1 ||
      !actorIds[0] || !view.witnesses.includes(actorIds[0]) || !party.every(h=>!h.playerId || view.witnesses.includes(h.playerId)) ||
      !groupEvidence(plan,view.areaId,memory,view.witnesses,intents[0],update)))
    return "Group travel needs a present guide, prior shared local evidence, a known exit and a completed preparation. Never infer departure.";
  for (const entry of update.outcomes ?? []) {
    const leg=entry.proposedJourney;
    if (!leg) continue;
    const option=plan && leg.from===view.areaId && journeyOptions(plan,memory,leg.from,party,new Set(resolved))
      .find(o=>o.npc===leg.npc && o.to===leg.to && o.preparationId===leg.preparationId);
    const hero=party.find(h=>h.playerId===actorIds[0]);
    if (!option || entry.status!=="deferred" || entry.action!==0 || intents.length!==1 || !preservesPassengers(intents[0],option) ||
        !hero || entry.quote!==proposedTripText(characterNarrationName(hero,party),option) || spoken!==entry.quote ||
        update.outcomes?.length!==1 || !actorIds[0] || !view.witnesses.includes(actorIds[0]) ||
        !party.every(h=>!h.playerId || view.witnesses.includes(h.playerId)) ||
        Object.keys(update).some(k=>k!=="outcomes" && update[k as keyof StoryUpdate]!==undefined))
      return "Only propose a known companion and clear exit for a single shared clarification.";
  }
  if (plan && intents.length) for (const {sources} of priorReadings(plan,memory,view,intents.join(" "))) {
    if (sources.some(source=>new RegExp(`\\b(?:no (?:confirmed|recorded|established) ${source}(?:[.,;!]| (?:among|at|here|in|is)\\b)|${source} (?:has |was )?never (?:been )?(?:seen|read|confirmed|recorded)\\b)`,"i").test(spoken)))
      return "The party already read this source. Distinguish what it said from what it did not establish.";
  }
  const pending=update.outcomes?.filter(o=>o.status==="pending-effect");
  if (plan?.length==="one-off" && pending?.length) {
    const move=puzzle?.kind==="bypassed" && puzzle.moves?.length===1 &&
      plan.preparation?.puzzles[puzzle.index]?.mechanics?.moves?.[puzzle.moves[0]];
    if (!move || move.effect!=="bypass" || !move.pendingCommand || pending.length!==1 || !pending[0].quote.includes(puzzle!.quote))
      return "Only a paid bypass with a recorded follow-up command can be pending-effect. Mark an unmet trigger blocked or leave an unfinished request deferred.";
  }
  if (plan?.length==="one-off" && view.areaId) {
    for (const [index,p] of (plan.preparation?.puzzles ?? []).entries()) {
      if (p.areaId!==view.areaId || resolved.includes(index) || !p.mechanics?.moves ||
          puzzle?.index===index && !["clue","test"].includes(puzzle.kind)) continue;
      // Eliminating both alternatives solves a three-way puzzle just as
      // surely as naming the winner. Keep the two source facts separate.
      if(p.mechanics.socketBoard && p.writtenSources?.length===2 && eliminatesPair(spoken))
        return "Give the written clues verbatim. Do not eliminate options or draw the conclusion for the players.";
      const step=p.mechanics.steps?.[memory?.mechanisms?.find(m=>m.index===index)?.completedSteps ?? 0];
      if (!step || intents.some(t=>command(t)===command(step))) continue;
      const instruction=command(step);
      if (instruction.split(" ").length>=3 && spoken.split(/(?<=[.!?])\s+/).some(s=>{
        const words=command(s);
        const object=instruction.split(" ").slice(1).join(" ");
        return words===instruction || ["is correct","is right answer","is only choice","is solution"].some(suffix=>
          ` ${words} `.includes(` ${object} ${suffix} `)) ||
          ["you should","you must","so","therefore","answer is to","you need to","i recommend","we should","try"].some(prefix=>
          ` ${words} `.includes(` ${prefix} ${instruction} `));
      })) return "State only the observed clues. Leave the winning move for the players to deduce.";
    }
    for (const mechanism of memory?.mechanisms ?? []) {
      if (mechanism.index===puzzle?.index || plan.preparation?.puzzles[mechanism.index]?.areaId!==view.areaId ||
          !/^(?:place peg in|test) \w+ socket$/.test(command(mechanism.setting ?? ""))) continue;
      if (spoken.split(/(?<=[.!?])\s+/).some(line=>!nonEvent(line) && !thwarted(line) &&
          /\b(?:peg (?:is|was|has been) (?:lifted|removed|withdrawn)|(?:lifts|removes|withdraws) the peg|peg comes free|no socket is selected)\b/i.test(line)))
        return "The peg remains in its recorded socket. Only a validated control action can remove it.";
    }
    // A last-minute prerequisite cannot exist only in the narrator's prose:
    // it would disappear as soon as the player selects a prepared route.
    if (view.areaId===climaxArea(plan) && !memory?.finale && !update.puzzle &&
        spoken.split(/(?<=[.!?])\s+/).some(line=>
          /\b(?:must|needs? to|has to) be (?:secured|attached|installed|repaired|connected|replaced|removed|unlocked|restored|fixed|opened)\b[^.!?]*\bbefore\b/i.test(line) &&
          !memory?.world?.some(f=>f.quote===line && view.witnesses.every(id=>f.witnesses.includes(id)))))
      return "Do not add an unrecorded prerequisite to the final choice. State the established obstacle or explain the available approaches.";
    const narration=spoken.replace(/“[^”]*”|"[^"]*"/g," ").split(/(?<=[.!?:])\s+/);
    for (const index of plan.npcs.keys()) {
      const presence=npcPresence(plan,memory,index);
      const locations=update.npcs?.filter(n=>n.npc===index && n.facet==="location") ?? [];
      if (locations.length>1) return "Record one location per person for this scene.";
      const names=npcNames(plan,index);
      const movement=locations.length && locationEvidence(locations[0].quote,names,spoken);
      if (movement==="unrelated") return "Cite the named person whose location changed, or omit the location note.";
      if (presence.areaId===view.areaId && presence.available) {
        // A starting resident needs no arrival event. A third party's
        // statement about them is testimony, not a change of location.
        if (movement!=="departure" && presence.witnessedBy(view.witnesses) &&
            narration.some(line=>!nonEvent(line) && !line.includes("?") && names.some(name=>
              new RegExp(`^(?:.* because )?${name} (?:has no recorded arrival|has not arrived|is not here|is absent)(?: here| at ${command(view.location)})?$`,"u").test(command(line)))))
          return "That person is already here. Answer the local request without inventing a new arrival.";
        continue;
      }
      // A hero can share an absent resident's given name. Exclude only the
      // cited hero's question to the submitted recipient, never the reply.
      let dialogue=spoken;
      if(names.length>1) for(const o of update.outcomes ?? []) {
        const id=actorIds[o.action];
        const hero=id && party.find(h=>h.playerId===id);
        if(!hero || !view.witnesses.includes(id) || hero.hp<=0 || !["resolved","success","failure"].includes(o.status)) continue;
        const actor=characterNarrationName(hero,party);
        if(command(actor)!==names[1] || !o.quote.startsWith(`${actor} asks `)) continue;
        const request=command(intents[o.action] ?? "");
        const passage=request.match(/^ask (\p{L}+) for passage$/u);
        const target=passage ?? (o.status==="resolved" && request.match(/^ask (\p{L}+) (?:where|who|why|when|how|what|whether|if|about)\b/u));
        if(!target || !command(o.quote).startsWith(`${names[1]} asks ${target[1]} `)) continue;
        if(passage && !`${command(o.quote)} `.startsWith(`${names[1]} asks ${target[1]} for passage `)) continue;
        dialogue=dialogue.replace(o.quote,()=>o.quote.slice(actor.length));
      }
      const actsHere = dialogueHere(dialogue,names) || dialogue.split(/(?<=[.!?])\s+/).some(s=>{
        if (/\b(?:letter|note|recording|message|through|from|across|over the)\b/i.test(s)) return false;
        // In "Ada tells Jo that Ren says ...", only Ada speaks here.
        // Remove just the embedded attribution, retaining later actions.
        const line=command(s.replace(/“[^”]*”|"[^"]*"/g," "));
        const direct=names.reduce((rest,name)=>rest.replace(
          new RegExp(`^((?:\\p{L}+ ){1,3}(?:tells|informs|reminds) (?:\\p{L}+ ){1,3}that) ${name} says\\b`,"u"),"$1"),line);
        return names.some(name=>new RegExp(`(?:^| )${name} (?:says|answers|replies|nods|smiles|whispers|murmurs|asks|speaks|calls out|hands|takes|steps forward|points)\\b`).test(direct));
      });
      if ((actsHere || movement) && presence.dead)
        return "That person is dead. Use a living witness or an established recorded message.";
      if ((actsHere || movement) && movement!=="arrival" &&
          !plan.preparation?.developments?.some((d,i)=>d.npc===index && d.areaId===view.areaId &&
            (update.developments?.some(e=>e.index===i) || memory?.developments?.some(e=>e.index===i && e.shown)) && locationEvidence(d.change,names)==="arrival"))
        return `NPC ${index} has no recorded arrival here. Use a local witness, or establish and record a plausible arrival before dialogue. For an established remote connection, say who answers through it in the reply sentence. Keep local speakers here.`;
    }
  }
  if (plan) for (const {role} of openingContacts(plan,memory,view,intents.join(" "))) {
    if (new RegExp(`\\b(?:no (?:nearby )?${role} (?:is |was )?(?:here|visible|present|in sight|nearby)|(?:nearby )?${role} is (?:absent|not here|nowhere to be found|not in sight))\\b`,"i").test(spoken))
      return `The opening showed a ${role} here. Answer from that witness's local observations or let them say they don't know. Do not import a distant person's identity or knowledge.`;
  }
  if (plan && intents.length) for (const contact of localContacts(plan,memory,view,intents.join(" "))) {
    const line = command(spoken);
    if (contact.names.some(name => name && new RegExp(`\\b(?:${name} (?:is |was |has )?(?:absent|not here|not in sight|nowhere to be found|gone home|already left)|(?:no sign of|cannot find) ${name}(?! s\\b))\\b`).test(line)) &&
        !update.npcs?.some(n => n.npc === contact.index && n.facet === "location" &&
          locationEvidence(n.quote,contact.names,spoken)==="departure"))
      return `${contact.name} is assigned to this scene. Resolve the interaction here unless an established event moved them. A handoff can fail without removing its recipient.`;
  }
  for (const entry of update.outcomes ?? []) {
    const intent = intents[entry.action];
    const playerId = actorIds[entry.action];
    if (!intent || !playerId || !["resolved","success","partial"].includes(entry.status)) continue;
    if (memory?.actions?.some(a => a.conflict && openAction(a) && a.location === view.location &&
        (command(a.intent) === command(intent) || conflict([{playerId,text:intent},{playerId:a.playerId,text:a.intent}]))))
      return "The conflicting actions are still open. Ask their owners to withdraw the incompatible plan first.";
    const parts = clauses(intent);
    const hero = party.find(h => h.playerId === playerId);
    if (plan && memory?.finale && entry.status!=="partial" && view.areaId===climaxArea(plan) &&
        /^(?:I )?(?:free|untie|release|untether|unbind|unshackle) /i.test(intent)) {
      const target=pendingRelease(plan,memory);
      const description=plan.areas.find(a=>a.id===view.areaId)?.description;
      if (target && releaseRequest(intent,description,target)===target &&
          (!hero || !releaseTarget(intent,entry.quote,characterNarrationName(hero,party),description)))
        return `A completed release needs direct evidence. Start the citation with the acting hero's name and “frees the ${target}.” If it did not happen, explain the obstacle instead.`;
    }
    if ((!puzzle || puzzle.kind === "clue") &&
        (isControlRequest(plan,view.areaId,intent) || parts.some(part => isControlRequest(plan,view.areaId,part))))
      return "That operation requires a recorded move. Resolve the control or explain why it cannot move.";
    const routes = plan?.mainStory.climax?.routes;
    if (plan && routes && plan.encounters[plan.mainStory.climax!.encounterIndex]?.areaId===view.areaId &&
        preparationClarification(plan,intent))
      return "Ask for the exact preparation before claiming it is ready. Keep the qualified request blocked.";
    if (!memory?.finale && !puzzle?.moves?.length && puzzle?.kind!=="bypassed" && routes && plan?.encounters[plan.mainStory.climax!.encounterIndex]?.areaId === view.areaId &&
        !routes.some(r => r.objective && objectiveCommand(intent,r.objective)) &&
        routes.some(r => r.objective && resemblesObjective(intent,r.objective)))
      return "The operation resembles a final choice. Ask for the exact approach before applying the result; mark deferred.";
    const requested = transfer(intent);
    const grant=permissionRequest(intent);
    if (grant && hero) {
      const name=command(characterNarrationName(hero,party));
      if (!memory?.custody?.some(c=>c.item===grant.item && c.holder===name && (!c.holderId || c.holderId===hero.id) &&
          !c.quantity && view.witnesses.every(id=>c.witnesses.includes(id))) ||
          party.filter(h=>h!==hero && h.playerId && view.witnesses.includes(h.playerId) &&
            command(characterNarrationName(h,party))===grant.recipient).length!==1 ||
          command(entry.quote)!==`${name} lets ${grant.recipient} take ${grant.item}`)
        return "Only the recorded holder can grant permission to a present recipient. State who lets whom take the item.";
    }
    const offer=promisedCollection(intent);
    if (offer && hero && entry.status!=="partial") {
      const name=characterNarrationName(hero,party);
      const matching=memory?.offers?.filter(o=>o.playerId===playerId && o.item===requested?.item && o.location===view.location &&
        o.promise===offer.promise && command(plan?.npcs[o.npc]?.name ?? "").split(" ")[0]===offer.npc &&
        view.witnesses.every(id=>o.witnesses.includes(id)));
      if (matching?.length!==1 || hero.hp<=0 || hero.supplies?.contactMadness || !view.witnesses.includes(playerId) ||
          memory?.custody?.some(c=>c.item===requested?.item) ||
          !plan || localContacts(plan,memory,view,intent).filter(n=>n.index===matching[0].npc).length!==1 ||
          command(entry.quote)!==`${command(name)} promises ${offer.npc} to ${offer.promise} ${command(name)} takes ${requested?.item} from ${offer.npc}` ||
          !update.npcs?.some(n=>n.npc===matching[0].npc && n.hero===hero.id && n.facet==="promise"))
        return "Use the actual offer, promise and named transfer from the speaker. Otherwise leave the unearned item with its holder.";
      continue;
    }
    if (requested && requested.mode !== "use" && plan && view.areaId && ambiguousCustody(plan,view.areaId,requested.item,memory))
      return "Several objects share that name. Ask which specific item the hero means before changing possession.";
    if ((requested || plan?.mainStory.climax?.routes?.some(r => r.objective && objectiveCommand(intent,r.objective))) &&
        (!hero || hero.hp <= 0 || hero.supplies?.contactMadness || !view.witnesses.includes(playerId)))
      return "Only a present, conscious actor can complete that operation.";
    if (hero && entry.status !== "partial" && introductionQuestion(intent)) {
      if (!introExchange(intent,entry.quote,characterNarrationName(hero,party)))
        return "Name the hero introducing themselves, the person and topic, and include the spoken answer in the same paragraph.";
      continue;
    }
    if (hero && /^(?:keep|stay) clear and ask /.test(command(intent)) && entry.status !== "partial") {
      const lead = entry.quote.split(/[“"]/)[0];
      if (!actorMention(lead,characterNarrationName(hero,party)) ||
          !/\b(?:stays?|keeps?|remaining|staying|keeping) clear\b/i.test(lead) ||
          !/\b(?:asks?|asking|questions?)\b/i.test(lead) ||
          !(/[“"][^“”"?]{8,}[”"]/.test(entry.quote) || /\b(?:answers|explains|replies|says)\b/i.test(entry.quote)))
        return "Keep the hero at a distance, show their question and include the speaker's reply in the same paragraph.";
    }
    // The rehearsed passage proves the actor, ordered operations, cost and
    // result. Generic clause matching can lose the "visible" modifier.
    if (hero && routes?.some(r => r.objective &&
        preparedSequence(intent,r.objective,characterNarrationName(hero,party))?.quote === entry.quote)) {
      if(!validRescueCall(intent,hero,party,view.witnesses))
        return "Name a different standing companion and a dying patient present here. Do not assume anyone answers the call.";
      if (entry.status === "partial") return "The complete sequence cannot be recorded as partial.";
      continue;
    }
    if (hero && !puzzle && entry.status!=="partial" && helpAndAsk(intent)) {
      if (!helpExchange(intent,entry.quote,characterNarrationName(hero,party)))
        return "Begin with the hero helping with the requested task. Show the result, then the same hero asking the exact question and the speaker's quoted reply.";
      continue;
    }
    // "Ada catches the crate and secures it on the cart" has one subject.
    // Require both predicates, the exact object and the requested placement.
    if (hero && !puzzle && interception(intent) && entry.status!=="partial") {
      const target=witnessedInterception(intent,characterNarrationName(hero,party),entry.quote);
      if (!target || hero.hp<=0 || hero.supplies?.contactMadness || !view.witnesses.includes(playerId) ||
          memory?.custody?.some(c=>target===c.item || target.endsWith(` ${c.item}`)) ||
          nonEvent(entry.quote) || !assertedEvidence(spoken,entry.quote))
        return "Show the acting hero catching the free object and securing it at the requested location.";
      continue;
    }
    if (hero && !puzzle && parts.length===2 && accessInspection(intent) && entry.status!=="partial") {
      if (!completedAccess(parts,entry.quote,characterNarrationName(hero,party)))
        return "Name the hero and the same object in each step, then describe what the inspection reveals.";
      continue;
    }
    if (hero && !puzzle && parts.length===2 && entry.status==="success") {
      const actor=characterNarrationName(hero,party);
      const supply=plan?.areas.find(a=>a.id===view.areaId)?.movingItems;
      if(supply && plan?.openingAreaId===view.areaId && hero.hp>0 && !hero.supplies?.contactMadness &&
          view.witnesses.includes(playerId) && pulledClear(supply,actor,intent,entry.quote) &&
          assertedEvidence(spoken,entry.quote)) continue;
      const first=entry.quote.split(/(?<=[.!?])\s+/)[0];
      if ((entry.quote===fasteningPassage(intent,actor) || approachedFastening(intent,actor,first) &&
          !checkSetback(intent,entry.quote) && !/\b(?:slips|comes loose|breaks free|mistaken|instead)\b/i.test(entry.quote)) &&
          hero.hp>0 && !hero.supplies?.contactMadness && view.witnesses.includes(playerId)) continue;
    }
    // An exact jointly authored inspection already proved both operations.
    // Its sensory details need not repeat the object's name in each sentence.
    if (hero && !puzzle && parts.length===2 && entry.status==="resolved" && entry.together &&
        entry.quote===spoken.trim() && proof?.(entry,intent,playerId,
          /^(?:examine|inspect) .+ and lift its /i.test(intent) ? undefined : "steadyToRead")) continue;
    if (parts.length > 1 && !puzzle) {
      if (hero && parts.length===2 && /^ask\b/i.test(command(parts[0])) &&
          /\bwhile (?:catching|steadying|holding|bracing)\b/i.test(intent) && entry.status!=="partial" &&
          !confirmsVerb(parts[1],entry.quote,characterNarrationName(hero,party)))
        return "Show this speaker performing their own physical action in a separate sentence, or leave that step open.";
      const tokens = words(entry.quote);
      let last = -1;
      for (const [index,part] of parts.entries()) {
        const verb = interpret(part).verb;
        const forms=[verb,verb+"s",verb+"es",verb+"d",verb+"ed"];
        if (/[^aeiou]y$/.test(verb)) forms.push(verb.slice(0,-1)+"ies",verb.slice(0,-1)+"ied");
        const at = tokens.findIndex((w,i) => i > last && forms.includes(w));
        if(at<0 && index===1 && hero && entry.status==="success" &&
            caughtObjectFinding(intent,entry.quote,characterNarrationName(hero,party))) continue;
        if(at<0 && index===1 && entry.status==="success" && /^(inspect|examine)$/.test(verb))
          return "After the first step, explicitly name the hero inspecting the same object and give the observable result. Cite the whole paragraph.";
        if (at < 0 && (entry.status !== "partial" || parts.slice(index+1).some(p => hero && confirmsVerb(p,entry.quote,characterNarrationName(hero,party)))))
          return `Action ${entry.action}, step ${index+1}: the citation is missing “${verb}” in sequence. Name the actor and use each requested verb in order in the same paragraph. Stop at the first unmet prerequisite.`;
        if (at < 0) break;
        if (at >= 0) last = at;
      }
    }
    if (parts.length > 1 && hero && !puzzle && entry.status !== "partial" &&
        parts.some(part => !completedIntent(part,entry.quote,characterNarrationName(hero,party))))
      return "Show the result of each requested step, or mark partial and leave the unfinished steps open.";
  }
  if (repeatedState(spoken)) return "The last passage repeats a state. State each physical result once.";
  const quotes = [update.deduction, update.goal, update.danger, update.fact, callback?.quote, puzzle?.quote, puzzle?.alternative, puzzle?.cost,
    update.journal?.text, update.milestone?.quote, ...update.knowledge?.map(({ fact }) => fact) ?? [],
    ...[...update.world ?? [], ...update.npcs ?? [], ...update.developments ?? [], ...update.complete ?? []].map(({ quote }) => quote),
    ...(update.settled ?? []).map(({ quote }) => quote),
    ...(update.outcomes ?? []).map(({ quote }) => quote)];
  if (quotes.some((line) => line && !spoken.includes(line))) {
    if (puzzle?.kind === "clue" && !spoken.includes(puzzle.quote))
      return "Cite the spoken clue with its zero-based paragraph number in story.puzzle.quote. Do not narrate a physical move.";
    if (puzzle && [puzzle.quote,puzzle.cost,puzzle.alternative].some(line => line && !spoken.includes(line)))
      return "Puzzle evidence is missing. Narrate the exact prepared response once and quote it verbatim.";
    return "Use verbatim spoken excerpts from this turn for story notes. Retry ask_player with zero-based paragraph numbers (0 for the first paragraph) instead of paraphrases. Omit unsupported optional notes.";
  }
  const contradiction = consistencyError(update, spoken, plan, memory, intents, party, actorIds,view,proof);
  if (contradiction) return contradiction;
  if ([...update.outcomes ?? [], ...update.complete ?? [], ...update.settled ?? []].some(({ quote }) =>
    !meaningfulOutcome(quote, party.map(({ name }) => name)))) return "Quote the action's observable result, not an actor or fragment.";
  const heroIds = party.filter(({ playerId }) => playerId && view.witnesses.includes(playerId)).map(({ id }) => id);
  if (update.knowledge?.some(({ characterIds }) => characterIds.some((id) => !heroIds.includes(id)))) return "Use a character in the outgoing scene.";
  if (update.npcs?.some(({ npc, hero }) => !plan?.npcs[npc] || (hero && !heroIds.includes(hero)))) return "Use a prepared NPC and a present character ID.";
  if (update.pronunciations?.some(({ name }) => !spoken.includes(name) && !party.some((hero) => hero.name === name))) return "Use a spoken name or hero name.";
  if (update.developments?.some(({ index }) => {
    const event = plan?.preparation?.developments?.[index];
    return !event || event.areaId !== view.areaId || superseded(memory, event.change) ||
      !memory?.developments?.some((entry) => entry.index === index && !entry.shown);
  })) return "Choose a local, current, unseen development.";
  const finishesRemaining = (a:NonNullable<NarrativeMemory["actions"]>[number],quote:string,actor:string) => {
    const remaining = a.steps?.length ? a.steps.filter(step => !step.done).map(step => step.text) : clauses(a.intent);
    const access=accessInspection(a.intent);
    if (access && remaining.length===2) return completedAccess(access,quote,actor);
    const tokens = words(quote);
    let cursor = -1;
    return remaining.every(part => {
      if (!completedIntent(part,quote,actor)) return false;
      if (remaining.length === 1) return true;
      const verb = interpret(part).verb;
      cursor = tokens.findIndex((w,i) => i > cursor && [verb,verb+"s",verb+"es",verb+"d",verb+"ed"].includes(w));
      return cursor >= 0;
    });
  };
  function completedAccess(parts:string[],quote:string,actor:string) {
    if (nonEvent(quote) || thwarted(quote) || !assertedEvidence(spoken,quote)) return false;
    const [first,...rest]=quote.split(/(?<=[.!?;])\s+/);
    // One subject can govern both verbs, but the finding must follow the
    // exact object in the same clause. Don't borrow another hero's result.
    const [verb,...target]=command(parts[1]).split(" ");
    const shared=`${command(actor)} ${interpret(parts[0]).verb}s and ${verb}s ${target.join(" ")} and `;
    const line=command(first);
    if (line.startsWith(shared) && /^(?:finds|sees|notices|spots) .+/.test(line.slice(shared.length)))
      return inspectionResult(parts[1],first);
    const inspection=rest.join(" ");
    return confirmsVerb(parts[0],first,actor) && confirmsVerb(parts[1],inspection,actor) &&
      inspectionResult(parts[1],inspection);
  }
  if (update.complete?.some(({ actionId, quote }) => !memory?.actions?.some((a) => {
    const hero = party.find(h => h.playerId === a.playerId);
    return a.actionId === actionId && hero && canFinishByNote(a,plan,view,party) &&
      assertedEvidence(spoken,quote) && finishesRemaining(a,quote,characterNarrationName(hero,party));
  }))) return "Choose an outstanding action in this group and quote its actor and result.";
  if (update.settled?.length) {
    const prior = memory && recallScene(memory, view).scene;
    for (const { index, quote } of update.settled) {
      const line = prior?.deferred?.[index];
      if (!line || !assertedEvidence(spoken,quote)) return "Choose an outstanding deferred action and cite the complete result.";
      const linked = memory?.actions?.filter(a => a.status === "deferred" && a.evidence === line && a.location === view.location) ?? [];
      if (!linked.length || linked.some(a => {
        const hero = party.find(h => h.playerId === a.playerId);
        return !hero || !canFinishByNote(a,plan,view,party) ||
          !finishesRemaining(a,quote,characterNarrationName(hero,party));
      })) return "Quote the deferred hero's actual result for this action in this scene.";
    }
  }
  if (update.outcomes && new Set(update.outcomes.map(({ action }) => action)).size !== update.outcomes.length) {
    return "Give each action only one outcome.";
  }
  for (const entry of update.outcomes ?? []) {
    const duplicates = update.outcomes!.filter(o => keyOf(o.quote) === keyOf(entry.quote));
    if ((duplicates.length > 1 || entry.together) && (!entry.together || entry.together.length !== duplicates.length ||
        duplicates.some(o => !entry.together!.includes(o.action) || o.status !== entry.status ||
          !intents[o.action] || !subjectMatch(intents[o.action], entry.quote))))
      return "Give separate results unless the named heroes worked together on the same task.";
  }
  if (callback?.npc !== undefined && !plan?.npcs[callback.npc]) return "Use an existing NPC index or omit npc.";
  // A move's exact feedback cannot be narrated as mere scenery and
  // disappear on the next visit. Require the corresponding state change.
  // The exact paid response can include the entire ordinary result. Remove
  // that one occurrence only when checking this station's advance moves.
  const paid=puzzle?.kind==="bypassed" && puzzle.moves?.length===1 &&
    plan?.preparation?.puzzles[puzzle.index]?.mechanics?.moves?.[puzzle.moves[0]];
  const outsidePayment=paid && paid.effect==="bypass" && paid.response===puzzle?.quote &&
    puzzle.cost===paid.response ? spoken.replace(paid.response," ") : spoken;
  // A paraphrased shutter drop is still a lock. A warning about a future
  // wrong turn or a reminder of an existing lock is not a new transition.
  const shutterDrop=spoken.replace(/“[^”]*”|"[^"]*"/g," ").split(/(?<=[.!?])\s+/).some(s=>
    /^(?:a |the )?shutters? (?:rattles? down|drops?|falls?|slams? shut|close[sd]?|blocks?)\b.*\b(?:each of the |all )?three paths\b/i.test(s.trim()) &&
    !/\b(?:if|unless|would|could|might|may|never|not)\b/i.test(s));
  if(shutterDrop && plan?.preparation?.puzzles.some((p,index)=>p.areaId===view.areaId &&
      !resolved.includes(index) && !memory?.mechanisms?.some(m=>m.index===index && (m.locked || m.outcome)) &&
      p.mechanics?.moves?.some(m=>m.locksUntilBypass && m.response.includes("shutters block all three paths")) &&
      !(puzzle?.index===index && locksBoard(p,puzzle))))
    return "A shutter drop requires a recorded wrong path. Keep the crossing unchanged for an unresolved action.";
  const unrecorded = plan?.preparation?.puzzles.some((p,index) => p.areaId === view.areaId &&
    !resolved.includes(index) && !memory?.mechanisms?.some(m => m.index === index && m.outcome) &&
    p.mechanics?.moves?.some((move,i) => (move.effect === "advance" || move.locksUntilBypass ||
      lockedKeys(p,move.action) || move.effect === "bypass") &&
      move.at >= (memory?.mechanisms?.find(m => m.index === index)?.completedSteps ?? 0) &&
       (` ${command(move.effect==="bypass" ? spoken.replace(/“[^”]*”|"[^"]*"/g," ") :
          move.effect==="advance" && puzzle?.index===index ? outsidePayment : spoken)} `.includes(` ${command(move.response)} `) ||
        // Joining sentences with "then" must not let an irreversible
        // transition disappear from the saved state.
        move.effect==="advance" && move.response.split(/(?<=[.!?])\s+/).filter(sentence=>{
          const clause=command(sentence);
          return clause.split(" ").length>=3 && ` ${command(puzzle?.index===index ? outsidePayment : spoken)} `.includes(` ${clause} `);
        }).length>=2 ||
        // A winning move and its paid bypass can open the same door.
        // Check shortened claims outside the exact recorded response; the
        // transition below still verifies that response and the price.
        [...command(move.response).matchAll(/\b(\w+) (?:clicks open|swings open|opens)\b/g)].some(([,subject]) =>
          (puzzle?.index===index && puzzle.moves?.length ? spoken.replace(puzzle.quote,"") : spoken)
            .split(/(?<=[.!?])\s+/).some(s => new RegExp(`^${subject} (?:clicks open|swings open|opens)\\b`).test(command(s))))) &&
       !(puzzle?.index === index && (puzzle.moves?.includes(i) ||
        move.locksUntilBypass && puzzle.moves?.some(j=>{
          const recorded=p.mechanics?.moves?.[j];
          return recorded?.locksUntilBypass && recorded.response===move.response;
        }) || move.effect==="bypass" && puzzle.kind==="bypassed" ||
        puzzle.kind === "solved" && puzzle.alternative))));
  if (unrecorded) return "That response requires a recorded move. Record the completed moves or defer the unconfirmed operation without narrating its result.";
  for (const saved of memory?.mechanisms ?? []) {
    const apparatus = plan?.preparation?.puzzles[saved.index];
    if (!apparatus || apparatus.areaId !== view.areaId || saved.outcome || resolved.includes(saved.index) ||
        puzzle?.index === saved.index && puzzle.moves?.length) continue;
    if (apparatus.mechanics?.socketBoard?.wrongCommit==="lock" && !saved.locked &&
        spoken.split(/(?<=[.!?])\s+/).some(line=>!nonEvent(line) && !/\b(?:if|would|could|might|when|unless)\b/i.test(line) &&
          /\b(?:board|selector|peg|handle|sockets?|panel|mechanism)(?: and (?:the )?(?:peg|handle))? (?:locks?(?: up)?|(?:is|are|has|have) (?:now |just )?locked)\b/i.test(line)))
      return "A board can lock only on a recorded wrong pull. Use the saved peg position and the prepared handle response.";
    const preview = socketPreview(apparatus,saved.setting);
    if (!preview || !/\bglass strip\b/i.test(apparatus.mechanics?.orientation ?? "")) continue;
    for (const line of spoken.toLowerCase().split(/[.!?;]+/)) {
      if (/\b(?:previously|earlier|was|remember|had|would|if)\b/.test(line) ||
          !/\b(?:glass strip|peg|socket|preview)\b/i.test(line+" "+intents.join(" "))) continue;
      const position=line.match(/\bpeg (?:rests|sits|remains|is seated|is) in the (left|middle|right) socket\b/);
      if (position && position[1]!==preview.position && !/\b(?:could|might|unless)\b/.test(line))
        return "The peg position contradicts the saved setting. An observation cannot move the peg.";
      for (const color of line.matchAll(/\b([a-z]+-colou?red|green|red|blue|white|yellow|amber|violet|gold|orange) (?:line|preview)\b|\b(?:strip|line|preview) (?:glows|is|remains|shows) (?:a )?([a-z]+-colou?red|green|red|blue|white|yellow|amber|violet|gold|orange)\b/g)) {
        const absent=/\b(?:no|not|without) (?:an? )?$/.test(line.slice(0,color.index)) ||
          /^ is (?:absent|not visible|gone)\b/.test(line.slice(color.index+color[0].length));
        if (((color[1] ?? color[2])===preview.color)===absent)
          return "The readout contradicts the saved setting. Use only the current socket’s prepared preview.";
      }
    }
  }
  if (!puzzle) return null;
  if (!plan?.preparation?.puzzles[puzzle.index]) return "Choose an existing puzzle index.";
  if (blockedStations(plan,memory,new Set(resolved)).has(puzzle.index))
    return "This station is not exposed yet. Resolve the obstruction first.";
  const records = memory?.puzzles.filter(({ index }) => index === puzzle.index) ?? [];
  const physical = memory?.mechanisms?.find(({ index }) => index === puzzle.index);
  if (physical?.outcome || resolved.includes(puzzle.index) || records.some(({ outcome }) => outcome)) return "That puzzle is already settled. Continue from its consequences.";
  const prepared = plan.preparation.puzzles[puzzle.index];
  if (needsStationInput(prepared,puzzle) && missingStationInput(plan,puzzle.index,new Set(resolved)))
    return "The required input has not been made yet. Leave the controls unchanged and explain what is missing.";
  if (physical?.locked && puzzle.kind!=="bypassed" && puzzle.kind!=="clue")
    return "The saved mechanism is locked. Only the prepared bypass with explicit payment can move it.";
  if (puzzle.moves?.length && spoken.replace(puzzle.quote,"").split(/(?<=[.!?])\s+/).some(line =>
      /\b(?:never moved|did not move|immediately (?:lifts? it out|undoes it))\b/i.test(line) &&
      (/\bit\b/i.test(line) || words(line).some(w => /^(peg|lever|handle|selector|switch|wheel)$/.test(w) &&
        words(prepared.setup+" "+prepared.mechanics?.orientation).includes(w)))))
    return "The control cannot move and remain unmoved. Describe only the recorded transition.";
  if (view.areaId !== undefined && prepared.areaId !== view.areaId) return "This mechanism is not in the current scene.";
  if (puzzle.kind==="clue" && prepared.writtenSources?.length && intents.length===1) {
    const request=command(intents[0]);
    const citation=` ${command(puzzle.quote)} `;
    const sources=plan.preparation.puzzles.flatMap(p=>p.writtenSources?.map(command) ?? []);
    const named=sources.filter(s=>s && (` ${request} `).startsWith(` read ${s} `) && citation.includes(` ${s} `));
    if (named.length && !prepared.writtenSources.some(s=>named.includes(command(s))))
      return "That written source belongs to a different station. Keep its clues there. If the requested source is absent, explain that and offer a local source without reading it.";
  }
  const steps = prepared.mechanics?.steps;
  if (puzzle.alternative && (keyOf(puzzle.alternative) === keyOf(puzzle.quote) || !meaningfulOutcome(puzzle.alternative) ||
    !/\b(by|using|because|instead|so|with|through|holds?|matches?|prevents?)\b/i.test(puzzle.alternative)))
    return "Separately explain how the attempted method satisfies the rule.";
  if (prepared.mechanics?.moves && view.areaId !== undefined) {
    let attempts = intents.map(text=>stationRequest(plan,puzzle.index,text) ?? "");
    if (puzzle.kind !== "clue" && (actorIds.length || update.outcomes?.length)) {
      const eligible = update.outcomes?.filter(o => {
        const hero = party.find(h => h.playerId && h.playerId === actorIds[o.action]);
        if (!intents[o.action] || (actorIds.length && (!hero || hero.hp <= 0 || hero.supplies?.contactMadness || !view.witnesses.includes(actorIds[o.action]!)))) return false;
        if (!["resolved","success"].includes(o.status) && !(o.status === "pending-effect" && puzzle.kind === "bypassed")) return false;
        const tool=command(intents[o.action]).match(/\bwith (?:(?:my|its) )?(stick|pencil|rod|stylus|dowel|mallet|clapper)$/)?.[1];
        if (tool && hero && (memory?.custody?.some(c=>c.item.split(" ").at(-1)===tool &&
          (c.holderId ? c.holderId!==hero.id : c.holder!==command(characterNarrationName(hero,party)))) ||
          memory?.world?.some(f=>command(f.subject).split(" ").includes(tool) && ["consumed","destroyed","missing"].includes(f.condition ?? "")))) return false;
        if (hero && !actorMention(o.quote,characterNarrationName(hero,party))) return false;
        if (hero && puzzle.moves?.length && !o.quote.includes(puzzle.quote) &&
            !assertedEvidence(spoken,`${o.quote} ${puzzle.quote}`)) return false;
        if (inspectionPreview(prepared,intents[o.action]) &&
            (!hero || !o.quote.startsWith(inspectionPassage(characterNarrationName(hero,party))+" "))) return false;
        return (!hero || assertedEvidence(spoken,o.quote) && puzzleActionEvidence(prepared,puzzle,characterNarrationName(hero,party),o.quote)) &&
          !!attempts[o.action] && !puzzleTransition(prepared,physical?.completedSteps ?? 0,{...puzzle},[attempts[o.action]],physical?.setting);
      }) ?? [];
      if (eligible.length !== 1) return "Bind the physical response to exactly one present hero's completed action. Do not move controls on a blocked or deferred action.";
      attempts = [attempts[eligible[0].action]];
    }
    const error = puzzleTransition(prepared, physical?.completedSteps ?? 0, puzzle, attempts,physical?.setting);
    if (error) return error;
  }
  if (steps) {
    const done = physical?.completedSteps ?? 0;
    const count = done + (puzzle.steps?.length ?? 0);
    const stopped=puzzle.kind==="test" && prepared.mechanics?.moves?.[puzzle.moves?.at(-1) ?? -1]?.locksUntilBypass;
    if (puzzle.steps && (!stopped && !["progress", "solved"].includes(puzzle.kind) || count > steps.length ||
        puzzle.steps.some((step, i) => step !== done + i))) return `Use consecutive steps beginning at ${done}.`;
    if (puzzle.kind === "solved" && count !== steps.length && !puzzle.alternative) return "Finish the remaining steps or quote how another approach satisfies the rule.";
    if (puzzle.kind === "progress" && count === steps.length) return "All steps are complete. Record solved.";
    if (puzzle.kind === "bypassed" && !puzzle.cost) return "Quote the accepted bypass cost.";
  }
  const previous = memory && recallScene(memory, view).puzzles.find((entry) => entry.index === puzzle.index);
  if (puzzle.hint && previous?.hint && hints.indexOf(puzzle.hint) <= hints.indexOf(previous.hint)) {
    return "This group already received that hint. Omit the repeated hint field.";
  }
  return null;
}

// A speaker can be introduced by role, then gesture before speaking. Only
// inspect narration adjoining direct speech, never names inside the reply.
function dialogueHere(text:string,names:string[]) {
  return text.split(/“[^”]*”|"[^"]*"/g).slice(0,-1).some(prefix=>{
    const line=prefix.trim().replace(/[.!?]$/,"").split(/(?<=[.!?])\s+/).at(-1) ?? "";
    if (/\b(?:letter|note|recording|message|through|from|across|over the|reads?|recalls?|remembers?|quotes?)\b/i.test(line)) return false;
    return names.some(name=>{
      const part=(` ${command(line)} `).split(` ${name} `);
      if (part.length!==2 || /\b(?:asks?|tells?|to|about|mentions?|calls?)\b/.test(part[0])) return false;
      const action=part[1].trim();
      return /^(?:[\p{L} -]{1,90} and )?(?:says|answers|replies|whispers|murmurs|asks|speaks|calls out)$/u.test(action) ||
        /^(?:[\p{L}-]+ ){0,5}(?:grips|rubs|adjusts|lowers|raises|straightens|folds|nods|smiles|gestures|points)(?: [\p{L} -]{1,90})?$/u.test(action);
    });
  });
}

// The request was already spoken. Link a witnessed answer (including a
// refusal) to that request, without performing anything discussed in it.
function answeredRequest(memory:NarrativeMemory|undefined,view:View,prior:Scene|undefined,
  actions:SkillCheckRound["actions"],update:StoryUpdate,passage:string[]) {
  const wait=actions[0], outcome=update.outcomes?.[0];
  if (!memory || !prior?.areaId || prior.areaId!==view.areaId || !sameGroup(prior.witnesses,view.witnesses) ||
      actions.length!==1 || !wait.actionId || wait.plannedCheck || !view.witnesses.includes(wait.playerId) ||
      !/^wait for (?:answer|response|reply)$/.test(command(wait.text)) || interpret(wait.text).clarify ||
      outcome?.action!==0 || outcome.status!=="resolved" ||
      update.puzzle || update.complete?.length || update.settled?.length) return;
  const spoken=passage.join(" ");
  if (spoken!==outcome.quote && !spoken.startsWith(outcome.quote+" ")) return;
  const response=outcome.quote.match(/^([\p{L} ’'-]+?) waits for (\p{L}+)['’]s (?:answer|response|reply)\. ([^“”"]+?)(?:answers|replies|says),? [“"]([^“”"]{8,})[”"]$/iu);
  if (!response || thwarted(response[3]) || nonEvent(response[3])) return;
  const [,actor,person,lead]=response;
  const [respondent,...gesture]=command(lead).split(" ");
  if (!["he","she","they",command(person)].includes(respondent) ||
      gesture.length && gesture.at(-1)!=="and" ||
      /[.!?;]|(?:^|\s)(?:but|while|unless|if|as|then|instead)\b/i.test(lead)) return;
  const controls=controlSnapshot(memory);
  const candidates=memory.actions?.filter(a=>a.status==="deferred" && !a.conflict && !a.check && !a.steps &&
    a.playerId===wait.playerId && a.actionId!==wait.actionId && a.location===view.location &&
    a.witnesses && sameGroup(a.witnesses,view.witnesses) && a.controlSnapshot===controls &&
    a.evidence && prior.deferred?.includes(a.evidence) && !superseded(memory,a.evidence) &&
    /^(?:ask|tell) /.test(command(a.intent)) && /(?:response|answer|reply) (?:remains uncertain|is pending)\.?$/i.test(a.evidence));
  if (candidates?.length!==1) return;
  const request=candidates[0];
  const intent=command(request.intent);
  const speaker=command(person);
  const expected=intent.replace(/^ask /,"asks ").replace(/^tell /,"tells ").replace(" and ask "," and asks ");
  const delivered=command(request.evidence!.split(/[.!?]/)[0]).replace("let group ","let us ");
  if (delivered!==`${command(actor)} ${expected}` || interpret(request.intent).condition ||
      interpret(request.intent).excluded || /[;"“”]|[.!?]\s*\S/.test(request.intent) ||
      /\b(?:then|pretend|imagine|while|afterwards)\b/.test(intent)) return;
  const recipients=intent.match(/^(?:ask|tell) (\p{L}+)(?: and (?:his|her|their) ([\p{L} ]+?))? (?:what|why|how|when|where|whether|about|to) /u);
  if (!recipients || recipients[1]!==speaker ||
      intent.startsWith("tell ") && !intent.includes(" and ask ") ||
      intent.includes(" and ask ") && !intent.includes(` and ask ${recipients[2] ? "them" : speaker} `) ||
      intent.split(" and ").length>1+Number(!!recipients[2])+Number(intent.includes(" and ask "))) return;
  if (recipients[2]) {
    const next=spoken.slice(outcome.quote.length).trim();
    if (!next || !command(next).startsWith(`${command(actor)} sees ${speaker} s ${recipients[2]} `) ||
        !/^[^.!?“”"]+[.!] (?:one|they) (?:calls? out|answers?|replies|say),? [“"][^“”"]{8,}[”"]/i.test(next) ||
        nonEvent(next) || thwarted(next.split(/[“"]/)[0])) return;
  }
  return {request,answer:wait.actionId};
}

/** Persist only the outgoing viewpoint, never a handoff, a proposed choice or secret input. */
export function rememberScene(memory: NarrativeMemory | undefined, view: View, text: string, update: StoryUpdate = {},
  interrupted: string[] = [], plan?: CampaignPlan | null, actions:SkillCheckRound["actions"]=[],
  present=view.witnesses): NarrativeMemory {
  const { scenes = [], callbacks = [], puzzles = [] } = memory ?? {};
  const prior = memory && recallScene(memory, view).scene;
  const passage = storyNarration(text);
  const answered=answeredRequest(memory,view,prior,actions,update,passage);
  const completed = memory?.actions?.filter(({ actionId }) => update.complete?.some((item) => item.actionId === actionId)) ?? [];
  const deferred = prior?.deferred?.filter((line, i) => !update.settled?.some(({ index }) => i === index) &&
    line!==answered?.request.evidence && !completed.some(({ evidence }) => evidence === line)) ?? [];
  for (const intent of interrupted) if (!deferred.includes(intent)) deferred.push(intent);
  for (const entry of update.outcomes ?? []) {
    if (entry.status === "deferred" && !deferred.includes(entry.quote)) deferred.push(entry.quote);
  }
  const scene: Scene = {
    ...view,
    goal: update.goal === undefined ? prior?.goal : update.goal ?? undefined,
    danger: update.danger === undefined ? prior?.danger : update.danger ?? undefined,
    opposition:update.danger===undefined ? prior?.opposition : oppositionAt(plan,view.areaId,update.danger ?? undefined),
    facts: recent(prior?.facts ?? [], update.fact, 6),
    recent: recent(prior?.recent ?? [], passage.at(-1)?.slice(0, 400).trimEnd(), 3),
    deferred: deferred.length ? deferred.slice(-8) : undefined,
  };
  const next: NarrativeMemory = {
    ...memory,
    scenes: [scene, ...scenes.filter((item) => !samePlace(item, view) ||
      !sameGroup(item.witnesses, view.witnesses))],
    callbacks: update.callback ? [{ ...view, ...update.callback },
      ...callbacks.filter((item) => item.quote !== update.callback?.quote || !samePlace(item,view) ||
        !sameGroup(item.witnesses, view.witnesses))] : callbacks,
    puzzles,
  };
  if (next.openingWitnesses && plan && view.areaId===plan.openingAreaId) {
    next.openingWitnesses=next.openingWitnesses.filter(({role})=>
      !new RegExp(`(?:^|[.!?] )the (?:nearby )?${role} (?:leaves|departs|exits|walks away|disappears)\\b`,"i").test(text));
  }
  if (answered) next.actions=memory!.actions!.map(a=>a===answered.request
    ? {...a,status:"resolved",fulfilledBy:answered.answer} : a);
  if (plan && update.outcomes && update.outcomes.length>1) {
    // Simultaneous discoveries cannot satisfy one another's prerequisites.
    const area=plan.areas.find(a=>a.id===view.areaId);
    const graph=area && observationGraph(area,memory,view.witnesses);
    for (const outcome of update.outcomes) {
      const action=actions[outcome.action];
      if (outcome.status!=="resolved" || !action || !view.witnesses.includes(action.playerId) ||
          !passage.join(" ").includes(outcome.quote)) continue;
      const subject=observationSubject(plan,memory,view,action.text);
      if(!subject) continue;
      const findings=area?.observations?.filter(o=>
        (o.kind==="read" || (o.kind ?? "inspect")==="inspect") && graph?.unlocked(o) &&
        o.subjects.some(s=>command(s)===subject) && outcome.quote.endsWith(`. ${o.finding}`));
      if (findings?.length!==1) continue;
      const finding=findings[0].finding;
      scene.facts=recent(scene.facts,finding,6);
      record(next,view,"discovery",view.location,finding);
    }
  }
  // The party hears the preparation, but only the local group can depart.
  if (plan && view.areaId) saveGroup(next,plan,view.areaId,present,actions,update);
  for (const { subject, quote } of update.world ?? []) currentFact(next, subject, quote, view.witnesses);
  const changes:NonNullable<StoryUpdate["npcs"]>=[];
  for (const entry of update.npcs ?? []) {
    const name = plan?.npcs[entry.npc]?.name;
    // An optional note about an already-local speaker can cite their whole
    // reply. It is not a departure, nor a change in anyone's availability.
    const names=name && plan ? npcNames(plan,entry.npc) : [];
    const presence=name && plan ? npcPresence(plan,next,entry.npc) : undefined;
    const local=view.areaId && presence?.areaId===view.areaId && presence.available;
    const movement=entry.facet==="location" && presence && locationEvidence(entry.quote,names,passage.join(" "));
    if (movement==="unrelated") continue;
    if (movement==="sighting") {
      if (local) record(next,view,"personal",`sighting:${entry.npc}:${entry.facet}:${entry.hero ?? "party"}`,entry.quote);
      continue;
    }
    if (movement==="departure" && presence?.areaId!==view.areaId) continue;
    if (name && local && entry.facet==="availability") {
      const narration=entry.quote.replace(/“[^”]*”|"[^"]*"/g," ");
      const line=command(narration);
      // A witnessed interaction with an already-present NPC is not travel.
      // Ignore direction words in dialogue and incidental "from" phrases.
      const named=names.some(n=>actorMention(narration,n));
      const present=named && (entry.quote!==narration ||
        /\b(?:finds?|sees?|spots?|meets?)\b/i.test(narration) && /\b(?:at|beside|by|near|here)\b/i.test(narration));
      const speech=entry.quote!==narration && names.some(n=>line.startsWith(n+" ") &&
        /^(?:says|answers|replies|whispers|lowers (?:his|her|their) voice(?: over [\p{L} ]+)?)$/u.test(line.slice(n.length+1)));
      if (speech || (present || dialogueHere(entry.quote,names)) &&
          !/\b(?:not|never|no longer|missing|nowhere|away|elsewhere|outside|left|absent|departed|unconscious|dying|killed|fled|disappeared|vanished|lost|last seen)\b/i.test(narration) &&
          !/\b(?:leaves?|depart\w*|exits?|goes|walks?|moves?|heads?|returns?|flees?|runs?|vanishes|disappears?|dies|dead|gone|absent|unavailable|falls?|collapses?|carried|taken|led|travels?|rides?|crosses|sails?|boards?)\b/i.test(narration)) {
        record(next,view,"personal",`sighting:${entry.npc}:${entry.facet}:${entry.hero ?? "party"}`,entry.quote);
        continue;
      }
    }
    changes.push(entry);
    const areaId = movement==="arrival" ? view.areaId ?? undefined : undefined;
    const availability=entry.facet!=="availability" ? undefined : /\b(dead|deceased|dies|died)\b/i.test(entry.quote) ? "dead" as const :
      /\b(absent|departed|unavailable|gone|left)\b/i.test(entry.quote) ? "absent" as const :
      /\b(present|available|returns|arrives|revived)\b/i.test(entry.quote) ? "present" as const : undefined;
    next.relationships = [{ ...entry, areaId, availability, witnesses: view.witnesses }, ...(next.relationships ?? []).filter((item) =>
      item.npc !== entry.npc || item.facet !== entry.facet || item.hero !== entry.hero ||
      (["knowledge", "favor", "grievance", "promise", "disclosed", "trade", "fulfilled", "broken"].includes(item.facet) && entry.quote !== item.quote))];
  }
  for (const entry of update.pronunciations ?? []) {
    next.pronunciations = [entry, ...(next.pronunciations ?? []).filter((old) => keyOf(old.name) !== keyOf(entry.name))].slice(0, 48);
  }
  if (update.complete || update.settled) next.actions = next.actions?.map((action) => {
    const done = update.complete?.find((item) => item.actionId === action.actionId) ??
      (action.status === "deferred" && action.location === view.location && present.includes(action.playerId) &&
        (!action.witnesses || present.every(id => action.witnesses!.includes(id)))
        ? update.settled?.find(({ index }) => prior?.deferred?.[index] === action.evidence) : undefined);
    return done ? { ...action, status: "resolved", evidence: done.quote,
      steps:action.steps?.map(step => ({...step,done:true})) } : action;
  });
  // A verbatim occurrence is enough to retire a queued event even if the model
  // omitted its bookkeeping. Observing the result doesn't repeat the event.
  const spoken = passage.join(" ");
  // A trade in preparation is not an offer until this hero hears its terms.
  if (plan) for (const outcome of update.outcomes ?? []) {
    const action=actions[outcome.action];
    if (!action || !view.witnesses.includes(action.playerId) || !["resolved","success"].includes(outcome.status)) continue;
    for (const npc of localContacts(plan,memory,view,action.text)) {
      const terms=witnessedOffer(plan.npcs[npc.index],npc.names,outcome.quote);
      if (!terms || next.custody?.some(c=>c.item===terms.item)) continue;
      const {item,promise}=terms;
      next.offers=[{npc:npc.index,playerId:action.playerId,location:view.location,item,promise,quote:outcome.quote,witnesses:view.witnesses},
        ...next.offers?.filter(o=>o.npc!==npc.index || o.playerId!==action.playerId) ?? []];
    }
  }
  next.developments = next.developments?.map((event) => {
    if (event.shown) return event;
    const prepared = plan?.preparation?.developments?.[event.index];
    const reported = update.developments?.some(({ index }) => index === event.index);
    if (!reported && !(prepared && prepared.areaId === view.areaId && spoken.includes(prepared.change))) return event;
    if (prepared && next.world?.some((fact) => keyOf(fact.subject) === keyOf(prepared.subject) && fact.quote === prepared.change)) {
      currentFact(next, prepared.subject, prepared.change, view.witnesses);
    }
    return { ...event, shown: true };
  });
  const event = update.puzzle;
  if (event) {
    const previous = memory && recallScene(memory, view).puzzles.find((item) => item.index === event.index);
    const record: Puzzle = {
      index: event.index, witnesses: view.witnesses,
      clues: recent(previous?.clues ?? [], event.kind === "clue" ? event.quote : undefined, 6),
      attempts: recent(previous?.attempts ?? [], event.kind === "test" ? event.quote : undefined, 6),
      testsSinceProgress: event.kind === "progress" || event.hint ? 0
        : Math.min(2, (previous?.testsSinceProgress ?? 0) + Number(event.kind === "test")),
      hint: event.hint ?? previous?.hint,
    };
    const moves=plan?.preparation?.puzzles[event.index]?.mechanics?.moves;
    const finalMove=moves?.[event.moves?.at(-1) ?? -1];
    // A sweep of spring tests records feedback but leaves no key selected.
    const sweep=event.kind==="test" && event.moves?.length===3 &&
      event.moves.every(i=>moves?.[i]?.effect==="test" && !moves[i].locksUntilBypass);
    const listening=event.kind==="test" && event.moves?.length===1 && finalMove?.effect==="test" &&
      !finalMove.locksUntilBypass && /^test (low|middle|high) (bell|gong)$/.test(command(finalMove.action));
    const lastMove=sweep || listening ? undefined : event.kind==="test" && !finalMove?.locksUntilBypass ? moves?.[event.moves?.[0] ?? -1] : finalMove;
    if (event.kind === "progress" || event.kind === "solved" || event.kind === "bypassed" || event.kind === "test" && lastMove) {
      const prior = memory?.mechanisms?.find(({ index }) => index === event.index);
      const done = prior?.completedSteps ?? 0;
      const apparatus = plan?.preparation?.puzzles[event.index];
      const beforeHandle = event.moves?.length === 2 ? apparatus?.mechanics?.moves?.[event.moves[0]].action : prior?.setting;
      const released=event.kind==="test" && command(finalMove?.action ?? "")==="pull handle" &&
        (finalMove?.effect==="reset" || finalMove?.effect==="test" && !finalMove.locksUntilBypass && /\bpeg pops loose\b/i.test(finalMove.response));
      const setting = released || lastMove?.effect === "reset" || event.reset && /^(?:lift|remove|withdraw) /i.test(lastMove?.action ?? "")
        ? undefined : event.kind==="solved" && /^pull (?:signal )?(?:handle|lever)$/.test(command(lastMove?.action ?? "")) &&
          /^(?:(?:place peg in|test|select) \w+ socket|select \w+)$/.test(command(beforeHandle ?? "")) ? beforeHandle :
          event.kind === "test" && lastMove?.effect === "advance" ? prior?.setting : lastMove?.action ?? prior?.setting;
      const locked = event.kind==="test" && apparatus && (lockedKeys(apparatus,setting) || locksBoard(apparatus,event));
      next.mechanisms = [{ index: event.index, progress: event.quote, setting, witnesses:view.witnesses,
        ...(locked && {locked:true}),
        completedSteps: event.reset ? 0 : done + (event.steps?.length ?? 0),
        cost: event.cost, outcome: event.kind === "progress" || event.kind === "test" ? undefined : event.kind },
        ...next.mechanisms?.filter(({ index }) => index !== event.index) ?? []];
      // Only a committed, authored final advance grants this benefit. Keep
      // the receipt with the mechanism so reload cannot refresh spent cover.
      const climax=plan?.mainStory.climax;
      const battle=climax?.requiredBattle;
      const id=`puzzle-cover:${event.index}`;
      if (plan?.length==="one-off" && climax && battle?.solveCover && battle.afterPuzzle===event.index &&
          view.areaId && apparatus?.areaId===view.areaId && plan.encounters[climax.encounterIndex]?.areaId===view.areaId &&
          event.kind==="solved" && finalMove?.effect==="advance" && !prior?.outcome &&
          finalMove.response===apparatus.mechanics?.proof?.result && event.quote.includes(finalMove.response) &&
          view.witnesses.length && !next.benefits?.some(b=>b.id===id)) {
        next.benefits=[...next.benefits ?? [],{id,areaId:view.areaId,consequence:finalMove.response,
          witnesses:[...view.witnesses],cover:true,spent:false}];
      }
      record.progress = event.kind === "test" ? event.reset ? undefined : previous?.progress : event.quote;
    } else record.progress = previous?.progress;
    if (event.kind === "solved" || event.kind === "bypassed") record.outcome = event.kind;
    next.puzzles = [record, ...puzzles.filter((item) => item.index !== event.index || !sameGroup(item.witnesses, view.witnesses))]
      .sort((a, b) => Number(!!b.outcome) - Number(!!a.outcome)).slice(0, 32);
  }
  if (text.trim()) {
    direct(next, view, {...update,npcs:changes}, !prior, memory);
    const area=plan?.areas.find(a=>a.id===view.areaId);
    if(area && next.ledger) bindDiscoveries(area,next.ledger.slice(0,next.ledger.length-(memory?.ledger?.length??0)));
    next.ledger = next.ledger?.map(item => {
      if (item.kind !== "branch" || item.areaId !== view.areaId || !spoken.includes(item.quote)) return item;
      const fact = next.world?.find(f => f.subject === item.subject);
      if (fact?.quote === item.quote) currentFact(next, item.subject, item.quote, view.witnesses);
      return { ...item, witnesses: [...new Set([...item.witnesses, ...view.witnesses])] };
    });
  }
  return next;
}

export function recallScene(memory: NarrativeMemory, view: View) {
  const shared = ({ witnesses }: { witnesses: string[] }) =>
    view.witnesses.length > 0 && view.witnesses.every((id) => witnesses.includes(id));
  const scene = memory.scenes.find((entry) => shared(entry) && samePlace(entry, view));
  const callbacks = memory.callbacks.filter(shared)
    .sort((a, b) => Number(samePlace(b, view)) - Number(samePlace(a, view)))
    .slice(0, 5).map(({ location, quote, npc }) => ({ location, quote, npc }));
  const known = memory.puzzles.filter(p=>view.witnesses.length && p.witnesses.length);
  const puzzles = [...new Set(known.map(({ index }) => index))].map((index) => {
    const rows = known.filter((row) => row.index === index);
    const { witnesses, ...latest } = rows[0];
    if (latest.progress && superseded(memory, latest.progress)) delete latest.progress;
    const step = Math.max(...rows.map(({ hint }) => hint ? hints.indexOf(hint) : -1));
    const hint = hints[step];
    const outcome = rows.find((row) => row.outcome)?.outcome;
    const settled = outcome || memory.mechanisms?.some((item) => item.index === index && item.outcome);
    return { ...latest, outcome, hint, stalled: !settled && latest.testsSinceProgress === 2,
      clues: [...new Set(rows.flatMap((row) => row.clues))].filter((line) => !superseded(memory, line)).slice(0, 6),
      attempts: [...new Set(rows.flatMap((row) => row.attempts))].slice(0, 6),
      nextHintIfStalled: settled ? undefined : hints[step + 1] };
  });
  return { scene, callbacks, puzzles };
}

export function uncoveredActions(actions: SkillCheckRound["actions"], party: Character[], text: string, update?: StoryUpdate, memory?: NarrativeMemory,
  proof?:InspectionProof) {
  const spoken = storyNarration(text).join(" ");
  return actions.flatMap(({ playerId, actionId, text: intent }, index) => {
    if (actionId && memory?.actions?.some((a) => a.actionId === actionId && !openAction(a))) return [];
    const hero = party.find((item) => item.playerId === playerId);
    const name = hero ? characterNarrationName(hero, party) : playerId;
    return update?.outcomes?.some((entry) => entry.action === index && spoken.includes(entry.quote) &&
      (actorMention(entry.quote, name) || actions.length === 1 &&
        !party.some(h => h !== hero && actorMention(entry.quote, characterNarrationName(h, party)))) &&
      (subjectMatch(intent, entry.quote, entry.status) || actions.length === 1 && update.puzzle?.quote === entry.quote) &&
      (update.puzzle || !["resolved","success"].includes(entry.status) || inspectionResult(intent,entry.quote) || proof?.(entry,intent,playerId)) &&
      !update.outcomes?.some(other => other !== entry && keyOf(other.quote) === keyOf(entry.quote) &&
        (!entry.together?.includes(other.action) || other.status !== entry.status)) &&
      meaningfulOutcome(entry.quote, party.map(({ name }) => name))) ? [] : [name];
  });
}
