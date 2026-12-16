import type { CampaignPlan, CampaignProgress, Character, CombatState, NarrativeMemory, SkillCheckRound } from "@dnd/shared";
import type { StoryUpdate } from "./story-memory";
import { command, completed, interpret, subjectMatch, words } from "./story-intent";
import { currentFact, decisionKey, openAction, superseded, unverifiedEnding } from "./story-state";

type View = { areaId?: string | null; location: string; witnesses: string[] };
type Entry = NonNullable<NarrativeMemory["ledger"]>[number];
const same = (a: string[], b: string[]) => a.length === b.length && a.every(id => b.includes(id));
const matches = (text: string, options: string[]) => !interpret(text).clarify && options.some(o => command(o) === command(text));

/** First inspection only. A changed landmark, unresolved action or active danger needs adjudication. */
export function preparedObservation(plan: CampaignPlan, areaId: string | null, memory: NarrativeMemory | undefined,
  intent: string, actor: string, actionId?: string) {
  if (interpret(intent).clarify || /[.!]\s*\S/.test(intent)) return;
  const subject = command(intent).match(/^(?:inspect|examine|study|look at|check) (.+)$/)?.[1];
  const area = plan.areas.find(a => a.id === areaId);
  if (!subject || !area?.observations?.length || memory?.scenes.some(s => s.location === area.name && s.danger) ||
      memory?.actions?.some(a => a.actionId !== actionId && a.location === area.name && openAction(a)) ||
      memory?.developments?.some(d => plan.preparation?.developments?.[d.index]?.areaId === areaId && !d.shown)) return;
  const matches = area.observations.filter(o => o.subjects.some(alias => command(alias) === subject));
  if (matches.length !== 1) return;
  const { finding, question, suggestions, subjects } = matches[0];
  if (!decisionKey(question) || unverifiedEnding(finding) || superseded(memory, finding) ||
      memory?.ledger?.some(e => e.areaId === areaId && (e.quote === finding || e.kind === "branch" || e.kind === "combat")) ||
      memory?.world?.some(f => subjects.some(alias => command(`${f.subject} ${f.quote}`).includes(command(alias))))) return;
  const text = `${actor} examines the ${subject}. ${finding}`;
  if (text.length > 400) return;
  return { text, prompt: { playerId: null, question, suggestions, suggestionChecks: [null, null],
    story: { fact: finding, outcomes: [{ action: 0, status: "resolved" as const, quote: text }] } } };
}

export function record(memory: NarrativeMemory, view: View, kind: Entry["kind"], subject: string, quote: string) {
  const item = { subject: subject.slice(0, 80), quote: quote.slice(0, 400).trim(), kind,
    witnesses: view.witnesses, areaId: view.areaId ?? undefined };
  if (!item.quote || memory.ledger?.some(e => e.kind === kind && e.subject === item.subject &&
    e.quote === item.quote && same(e.witnesses, view.witnesses))) return;
  memory.ledger = [item, ...memory.ledger ?? []];
}

/** Only exact player commands with confirmed outcomes or explicit host directions can set a terminal condition. */
export function achieved(plan: CampaignPlan | null, view: View, round: SkillCheckRound | undefined,
  outcomes: StoryUpdate["outcomes"], host: string | undefined, battleReady: boolean) {
  if (!plan || !battleReady || view.areaId !== plan.mainStory.milestones.at(-1)?.areaId) return;
  const choices = plan.mainStory.climax?.routes?.flatMap(({ objective }, route) =>
    objective && ((host && matches(host, objective.commands)) || (round && outcomes?.some(o =>
      completed(round, o.action, o.status) && matches(round.actions[o.action].text, objective.commands) &&
       (o.quote.includes(objective.result) || subjectMatch(round.actions[o.action].text, o.quote)) &&
       !/\b(?:not|never|cannot|fails?|failed|unable|tries|attempts|blocked|still closed|remains? (?:trapped|shut|locked)|doesn['’]t|can['’]t)\b/i.test(o.quote))))
      ? [{ route, condition: objective.condition }] : []);
  if (choices?.length === 1) return choices[0];
}

export function branchEffects(plan: CampaignPlan, memory: NarrativeMemory, view: View,
  round?: SkillCheckRound, outcomes?: StoryUpdate["outcomes"], clock?: { minute: number; departed: boolean }) {
  for (const branch of plan.preparation?.branches ?? []) {
    if (view.areaId !== branch.areaId || memory.ledger?.some(e => e.kind === "branch" && e.subject === branch.subject)) continue;
    const outcome = round && outcomes?.find(o => round.actions[o.action] && matches(round.actions[o.action].text, branch.commands));
    const effect = clock ? clock.minute >= branch.minutes ? branch.delay : clock.departed ? branch.detour : undefined
      : outcome && round ? outcome.status === "failure" ? branch.failure : completed(round, outcome.action, outcome.status)
        ? /^(ask|persuade|negotiate|bargain|offer)/.test(command(round.actions[outcome.action].text)) ? branch.negotiation : branch.success
        : undefined : undefined;
    if (!effect) continue;
    record(memory, { ...view, areaId: branch.affects, witnesses: [] }, "branch", branch.subject, effect);
    currentFact(memory, branch.subject, effect.slice(0, 400).trim(), []);
    if (branch.npc !== undefined) memory.relationships = [{ npc: branch.npc, facet: "objective", witnesses: [],
      quote: effect.slice(0, 400).trim() }, ...memory.relationships ?? []];
  }
}

export function direct(memory: NarrativeMemory, view: View, update: StoryUpdate, arrived: boolean) {
  const prior = memory.pace?.find(e => same(e.witnesses, view.witnesses));
  const beat = update.danger === null || update.puzzle?.kind === "solved" ? "release"
    : update.danger ? "pressure" : update.outcomes?.some(o => o.status === "failure") ? "complication"
    : update.fact || update.knowledge?.length ? "discovery" : arrived ? "arrival" : update.npcs?.length ? "reflection" : "curiosity";
  memory.pace = [{ beat, witnesses: view.witnesses, streak: prior?.beat === beat ? prior.streak + 1 : 1 },
    ...(memory.pace ?? []).filter(e => e !== prior)].slice(0, 24);
  for (const note of update.npcs ?? []) record(memory, view, "obligation", `${note.npc}: ${note.facet}`, note.quote);
  for (const fact of update.world ?? []) record(memory, view, "choice", fact.subject, fact.quote);
  if (update.fact) record(memory, view, "discovery", view.location, update.fact);
  if (update.deduction) record(memory, view, "deduction", view.location, update.deduction);
  for (const o of update.outcomes ?? []) if (o.status === "success" || o.status === "failure")
    record(memory, view, "personal", o.status, o.quote);
}

export function directorBrief(plan: CampaignPlan, memory: NarrativeMemory | undefined, view: View, party: Character[], crisis: boolean,
  submissions = "") {
  const shared = (e: { witnesses: string[] }) => !!view.witnesses.length && view.witnesses.every(id => e.witnesses.includes(id));
  const pace = memory?.pace?.find(e => same(e.witnesses, view.witnesses));
  const next = crisis ? "Crisis: immediate choice and consequence." : pace?.beat === "release" ? "Reflection: give someone affected a voice."
    : pace && pace.streak >= 3 ? ["pressure","complication"].includes(pace.beat) ? "Offer respite if safe." :
      "Change mode: surface an earned clue or have a local NPC initiate." : undefined;
  const area = plan.areas.find(a => a.id === view.areaId);
  const cast = party.filter(h => h.hp > 0 && h.playerId && view.witnesses.includes(h.playerId));
  const recent = (memory?.actions ?? []).slice(0, 40);
  const profiles = cast.map(h => {
    const background = h.profile?.background || h.backstory || "";
    const traits = new Set(words([h.ancestry, h.className, ...(h.skills ?? []), background].join(" ")));
    const hook = plan.preparation?.invitations?.find(i => i.areaId === view.areaId && i.aptitudes.some(a => traits.has(a.toLowerCase())));
    const personal = background.split(/(?<=[.!?])\s+/).filter(s => /\b(wants?|hopes?|fears?|owe|seeks?|family|friend|promise|lost)\b/i.test(s));
    const mine = recent.filter(a => a.playerId === h.playerId);
    const last = recent.findIndex(a => a.playerId === h.playerId && !openAction(a) && a.status !== "blocked");
    const conversations = memory?.relationships?.filter(e => e.hero === h.id && shared(e)).slice(0, 4) ?? [];
    const setbacks = mine.filter(a => ["deferred","interrupted","failure"].includes(a.status)).length;
    const contributions = mine.filter(a => ["success","resolved"].includes(a.status)).length;
    return { h, score: (last === -1 ? 41 : last) + 4 * setbacks - contributions - conversations.length + (hook ? 3 : 0),
      invitation: { hero: h.name, ancestry: h.ancestry, vocation: h.className, strengths: h.expertise?.length ? h.expertise : h.skills,
        background: (personal.join(" ") || background).slice(0, 260) || undefined, hook: hook ?? area?.scene?.choice,
        connections: conversations.map(c => c.npc), setbacks, contributions } };
  }).sort((a,b) => b.score - a.score);
  const localSubjects = new Set(memory?.ledger?.filter(e => e.areaId === view.areaId).map(e => e.subject));
  const relevant = new Set(words(`${view.location} ${area?.description} ${area?.scene?.goal}`).filter(w => w.length > 4));
  const mentioned = new Set(words(submissions).filter(w => w.length > 2 && !/^(the|and|with|from|for|our|that|this)$/.test(w)));
  const ranked = memory?.world?.filter(e => shared(e) || (!e.witnesses.length && localSubjects.has(e.subject))).map(e => ({
    e, score: words(`${e.subject} ${e.quote}`).filter(w => relevant.has(w)).length +
      (words(e.subject).some(w => mentioned.has(w)) ? 10 : 0) +
      (localSubjects.has(e.subject) ? 5 : 0),
  })).sort((a,b) => b.score - a.score).slice(0, 10).map(({ e }) => ({ subject: e.subject, quote: e.quote, known: shared(e) }));
  // Stop checking old quotes once the packet has enough current examples.
  const excerpts = (kind: Entry["kind"], max: number) => {
    const lines: string[] = [];
    for (const e of memory?.ledger ?? []) {
      if (e.kind !== kind || !shared(e) || superseded(memory, e.quote)) continue;
      lines.push(e.quote);
      if (lines.length === max) break;
    }
    return lines;
  };
  return {
    pace: pace && { previous: pace.beat, streak: pace.streak, next },
    invitation: profiles[0]?.invitation,
    currentFacts: ranked,
    deductionsNotTruth: excerpts("deduction", 3),
    consequences: memory?.ledger?.filter(e => e.areaId === view.areaId && ["branch","combat"].includes(e.kind) && !superseded(memory, e.quote) &&
      (shared(e) || !e.witnesses.length)).slice(0, 5).map(e => e.quote),
    epilogue: crisis ? (["personal","obligation","choice","discovery","combat","branch"] as const)
      .flatMap(kind => excerpts(kind, 2)) : undefined,
    mysteries: plan.preparation?.mysteries?.flatMap(({ leads, ...caseFile }) => {
      const local = leads.filter(l => l.areaId === view.areaId);
      return local.length ? [{ ...caseFile, leads: local }] : [];
    }),
    decisions: plan.preparation?.branches?.filter(b => b.areaId === view.areaId &&
      !memory?.ledger?.some(e => e.kind === "branch" && e.subject === b.subject)),
  };
}

export function combatChallenge(plan: CampaignPlan, progress: CampaignProgress, state: CombatState, end: string) {
  const index = state.storyClimax ? plan.mainStory.climax?.encounterIndex : state.storyEncounter;
  if (index === undefined) return;
  const bound = plan.encounters[index];
  const challenge = bound?.prep?.challenge;
  if (!challenge) return;
  const heroes = state.combatants.filter(f => f.kind === "pc");
  if (!heroes.length) return;
  const standing = heroes.some(h => h.hp > 0 && !h.withdrawn);
  const success = challenge.kind === "escape" ? heroes.every(h => h.withdrawn && h.hp > 0)
    : challenge.kind === "protect" ? heroes.every(h => h.hp > 0) && end === "victory"
    : standing && (state.round > challenge.rounds || end === "victory");
  return { areaId: bound!.areaId, subject: challenge.goal, quote: success ? challenge.success : challenge.failure };
}
