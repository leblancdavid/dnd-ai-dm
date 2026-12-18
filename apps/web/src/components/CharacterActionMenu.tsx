import { useState } from "react";
import { characterSupplies, SKILL_LABELS, ToolProficiencySchema, type Character, type Metamagic } from "@dnd/shared";
import { atWillInvocationSpells, bookRituals, canCastAsRitual, canCastInForm, characterSpells, characterTraining, characterWeapon, combatSpellSlotLevels, EXPLORATION_CANTRIP_EFFECTS, hasPactChain, mysticArcanumStatus, SCENE_MAGIC_SPELLS,
    canUseExplorationMetamagic, distantExplorationRange, familiarCanDeliverInExploration, hasEyesOfTheRuneKeeper, hasGazeOfTwoMinds, hasVoiceOfTheChainMaster, isSubtleCastingUnnoticeable,
    inspirationUses, LINEAGES, METAMAGIC, remainingSlots, spellSlotCapacity, supportsExplorationMetamagic,
    type ExplorationCantripEffect } from "@dnd/rules-engine";
import { SpellHelp } from "./RuleHelp";
import ConstructionSpellFields, { constructionDraft } from "./ConstructionSpellFields";
import TravelSpellFields, { travelDraft } from "./TravelSpellFields";
import InfluenceSpellFields, { influenceDraft } from "./InfluenceSpellFields";
import EnvironmentSpellFields, { environmentDraft } from "./EnvironmentSpellFields";
import SceneMagicFields, { sceneMagicDraft } from "./SceneMagicFields";
import SummonSpellFields, { summonDraft } from "./SummonSpellFields";
import { isSummoningSpell } from "@dnd/rules-engine";
import PlanarSpellFields, { planarDraft } from "./PlanarSpellFields";
import RecoverySpellFields, { recoveryDraft } from "./RecoverySpellFields";

interface Props {
  character: Character;
  disabled: boolean;
  onChoose: (action: string) => void;
}

export default function CharacterActionMenu({ character, disabled, onChoose }: Props) {
  const [action, setAction] = useState("");
  const [effect, setEffect] = useState<ExplorationCantripEffect>();
  const [detail, setDetail] = useState("");
  const [ritual, setRitual] = useState(false);
  const [chosenMetamagic, setMetamagic] = useState<Metamagic>();
  const [waterMode, setWaterMode] = useState("create");
  const known = characterSpells(character);
  const book = bookRituals(character);
  const atWillSpells = atWillInvocationSpells(character);
  const spellOptions = [...new Set([...known, ...book, ...atWillSpells])]
      .filter(({ key, castingTime }) => !["message", "mass_heal", "spiritual_weapon", "freedom_of_movement"].includes(key) && castingTime !== "reaction")
     .filter(spell => !character.supplies?.permanentForm && canCastInForm(character, character.supplies?.carriedWildShape, spell))
    .map((spell) => {
      const arcanum = mysticArcanumStatus(character, spell);
      const atWill = atWillSpells.includes(spell);
      const slots = atWill || !known.includes(spell) ? [] : combatSpellSlotLevels(character, spell);
      const [slot] = slots;
      const ritualEligible = canCastAsRitual(character, spell);
      const unavailable = spell.level > 0 && slot === undefined && !ritualEligible && !atWill;
      const slotText = atWill ? "at will · no slot" : arcanum ? `Mystic Arcanum · ${arcanum}`
        : spell.level === 0 ? "cantrip" : slot !== undefined ? `level ${slot} slot` : ritualEligible ? "ritual only" : "no slots left";
      const casting = arcanum ? " using Mystic Arcanum"
        : spell.level > 0 && slot !== undefined ? ` using a level ${slot} slot` : "";
        const value = spell.explorationEffects || spell.ritual || spell.exploration || spell.revival || SCENE_MAGIC_SPELLS.has(spell.key) ? spell.key : spell.key === "prayer_of_healing"
         ? `I spend 10 minutes casting Prayer of Healing${casting} on: ` : `I cast ${spell.name}${casting}.`;
      return { spell, value, slotText, unavailable, slot, slots, ritualEligible, atWill };
    });
  const selected = spellOptions.find(({ value }) => value === action);
   const readingRunes = action === "eyes_of_the_rune_keeper";
   const borrowingGaze = action === "exploration_gaze";
   const readingSecretSign = action === "secret-sign";
  const inspiring = action === "bardic-inspiration";
  const usingTool = action === "use-tool";
  const toolTraining = characterTraining(character).tools;
  const canInspire = character.className === "bard" && character.hp > 0 && !character.supplies?.carriedWildShape &&
    !character.supplies?.permanentForm && (character.supplies?.inspirationSpent ?? 0) < inspirationUses(character);
  const contactingFamiliar = action === "familiar-contact";
  const [familiarMode, setFamiliarMode] = useState("senses");
  const familiarVoice = hasVoiceOfTheChainMaster(character);
   const jumping = action === "exploration_jump";
  const selectedSpell = selected?.spell;
  const explorationDetails = selectedSpell?.ritual ?? selectedSpell?.exploration;
  const questionCount = selectedSpell?.key === "commune" ? 3 : selectedSpell?.key === "divination" ? 1
    : selectedSpell?.key === "contact_other_plane" ? 5 : 0;
  const sceneMagic = selectedSpell && (selectedSpell.revival || SCENE_MAGIC_SPELLS.has(selectedSpell.key));
  const castingAsRitual = Boolean(selected?.ritualEligible && (ritual || (!selected.atWill && selected.slot === undefined)));
  const metamagicOptions = selectedSpell && !castingAsRitual
    ? (characterSupplies(character).metamagic ?? []).filter(option => supportsExplorationMetamagic(selectedSpell, option)) : [];
  const metamagic = selectedSpell && chosenMetamagic && metamagicOptions.includes(chosenMetamagic) &&
    canUseExplorationMetamagic(character, selectedSpell, chosenMetamagic) ? chosenMetamagic : undefined;
  const distantRange = metamagic === "distant" && selectedSpell ? distantExplorationRange(selectedSpell) : undefined;
  const canUseFamiliar = selectedSpell && distantRange === undefined && !selected?.atWill &&
    familiarCanDeliverInExploration(selectedSpell) &&
    (character.className === "wizard" || spellOptions.some(({ spell }) => spell.key === "find_familiar"));
  const explorationSpell = selectedSpell?.explorationEffects ? selectedSpell : undefined;
  const effects = explorationSpell?.explorationEffects ?? [];
  const effectKey = effects.length === 1 ? effects[0] : effect;
  const selectedEffect = effectKey && effects.includes(effectKey) ? EXPLORATION_CANTRIP_EFFECTS[effectKey] : undefined;
  const weapon = characterWeapon(character);

  return (
    <details className="character-action-menu">
      <summary>Character actions</summary>
      <form onSubmit={(event) => {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
         const selection = form.get("action");
         if (disabled || typeof selection !== "string" || !selection) return;
          const distance = distantRange === undefined ? "" : ` The farthest target is ${form.get("distant-feet")} feet from me.`;
          const familiarFeet = form.get("delivery-familiar-feet");
          const continuousTouch = selectedSpell?.key === "identify" || selectedSpell?.key === "mending";
          const familiarDelivery = familiarFeet ? ` My familiar touches the target${continuousTouch ?
            " throughout the casting" : ""} and is ${familiarFeet} feet from me on this plane.` : "";
           if (usingTool && detail.trim()) {
             const tool = ToolProficiencySchema.safeParse(form.get("exploration-tool"));
             const task = detail.trim();
             if (tool.success) onChoose(`I use ${tool.data} to ${task}${/[.!?]$/.test(task) ? "" : "."}`);
           } else if (inspiring && canInspire && detail.trim()) {
            onChoose(`I give ${detail.trim()} Bardic Inspiration. They are ${form.get("inspiration-feet")} feet away and can hear me.`);
           } else if (readingRunes && detail.trim()) {
            onChoose(`I use Eyes of the Rune Keeper to read the writing on ${detail.trim()}.`);
          } else if (borrowingGaze && detail.trim()) {
            onChoose(`I ask ${detail.trim()} for permission to touch them and use Gaze of Two Minds to see and hear through them.`);
          } else if (readingSecretSign && detail.trim()) {
            onChoose(`I look for a hidden ${form.get("secret-language")} message at ${detail.trim()}.`);
         } else if (contactingFamiliar) {
           const feet = form.get("familiar-feet");
           const contact = familiarMode === "senses" ? "I use my familiar’s sight and hearing"
             : `I ${familiarMode === "speak" ? "speak through" : "communicate telepathically with"} my familiar: “${detail.trim()}”`;
           onChoose(`${contact}.${feet ? ` It is ${feet} feet away.` : ""}`);
         } else if (jumping && detail.trim()) {
           const step = form.get("jump-step");
           onChoose(`I attempt a ${form.get("jump-feet")}-foot ${form.get("jump-kind")} jump to ${detail.trim()} ` +
             `with ${form.get("jump-run-up")} feet of run-up${step ? `, using Step of the Wind to ${step}` : ""}.`);
         } else if (explorationDetails && selected && detail.trim()) {
          const method = castingAsRitual ? "as a ritual" : selected.atWill ? "at will through my Eldritch Invocation, without using a spell slot"
            : `using a level ${form.get("slot") ?? selected.slot} slot`;
          const alarmMode = form.get("alarm-mode");
          const alarmWidth = form.get("alarm-width");
          const exceptions = form.get("alarm-exceptions");
          const cargo = form.get("cargo-weight");
          const recipients = form.get("recipients");
          const destination = form.get("destination");
           const sense = form.get("clairvoyance-sense");
           const questions = String(form.get("divination-questions") ?? "").split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
           if (questionCount && (!questions.length || questions.length > questionCount || questions.some((line) => line.length > 160))) {
             const field = event.currentTarget.elements.namedItem("divination-questions");
             if (field instanceof HTMLTextAreaElement) {
               field.setCustomValidity(`Enter 1 to ${questionCount} questions, each up to 160 characters.`);
               field.reportValidity();
             }
             return;
           }
           const sending = form.get("sending-message");
           const gallons = form.get("gallons");
           const thoughtFocus = form.get("thought-focus");
          const details = [
            alarmMode && `Use a ${alarmMode} alarm.`,
            alarmWidth && `The warded area is ${alarmWidth} feet across.`,
            exceptions && `Exempt: ${exceptions}.`,
            cargo && `The disk will carry ${cargo} pounds.`,
            recipients && `Willing recipients: ${recipients}.`,
            destination && `Deliver to ${form.get("recipient")} at ${destination}. Message: “${form.get("message")}”`,
             sense && `I choose ${sense} through the sensor.`,
             questions.length > 0 && `Questions: ${questions.join("; ")}`,
             sending && `Message: “${sending}”${form.has("other-plane") ? " The recipient is on another plane." : ""}`,
             selectedSpell?.key === "create_or_destroy_water" && (gallons
               ? `${waterMode === "create" ? "Create" : "Destroy"} ${gallons} gallons in the container.`
               : waterMode === "rain" ? "Make it rain in the area." : "Clear fog from the area."),
             thoughtFocus && (thoughtFocus === "surface" ? "Read the creature's surface thoughts." : "Search for thinking creatures."),
             constructionDraft(selected.spell.key, form),
             travelDraft(selected.spell.key, form),
             influenceDraft(selected.spell.key, form),
             environmentDraft(selected.spell.key, form),
              sceneMagicDraft(selected.spell.key, form),
              summonDraft(selected.spell.key, form),
             planarDraft(selected.spell.key, form),
              recoveryDraft(selected.spell.key, form),
             explorationDetails.component && `I have ${explorationDetails.component}.`,
          ].filter(Boolean).join(" ");
           const option = metamagic ? ` with ${METAMAGIC[metamagic].name}` : "";
             onChoose(`I cast ${selected.spell.name}${option} ${method}: ${detail.trim()}.${distance}${familiarDelivery}${details ? ` ${details}` : ""}`);
        } else if (sceneMagic && selected && detail.trim()) {
          const revival = selected.spell.revival;
          const questions = form.get("corpse-questions");
          const contents = questions && typeof questions === "string" ? ` Questions: ${questions.trim().split(/\r?\n/).filter((line) => line.trim()).join("; ")}` : "";
          const materials = revival?.component ?? (selected.spell.key === "greater_restoration" ? "diamond dust worth 100 gp" : undefined);
           const newLineage = form.get("reincarnate-lineage");
            onChoose(`I cast ${selected.spell.name} using a level ${form.get("slot") ?? selected.slot} slot: ${detail.trim()}.${materials ? ` I have ${materials}.` : ""}${contents}${
             newLineage ? ` The DM-selected new ancestry is ${newLineage}.` : ""}`);
        } else if (!explorationDetails && !explorationSpell && !sceneMagic) onChoose(selection);
         else if (explorationSpell?.key === "druidcraft" && effectKey === "weather") {
           onChoose("I cast Druidcraft to learn the local weather for the next 24 hours.");
         }
         else if (explorationSpell && selectedEffect && detail.trim()) {
           const option = metamagic ? ` with ${METAMAGIC[metamagic].name}` : "";
            onChoose(`I cast ${explorationSpell.name}${option} to ${selectedEffect.label.toLowerCase()}: ${detail.trim()}.${distance}${familiarDelivery}`);
        }
      }}>
        <label className="field">
          <span>Choose an action for {character.name}</span>
          <select name="action" disabled={disabled} value={action} onChange={(event) => {
            setAction(event.target.value);
            setEffect(undefined);
             const option = spellOptions.find(({ value }) => value === event.target.value);
             setDetail(option?.spell.key === "false_life" || (option?.spell.key === "mage_armor" && option.atWill)
               ? character.name : "");
             setRitual(false);
             setMetamagic(undefined);
             setWaterMode("create");
          }}>
              <option value="">Choose a spell, skill, or weapon…</option>
               <option value="exploration_jump">Jump across a gap or up to a ledge</option>
               {canInspire && <option value="bardic-inspiration">Give an ally Bardic Inspiration</option>}
               {character.hp > 0 && !character.supplies?.carriedWildShape && <option value="use-tool">Use an exploration tool</option>}
              {(character.className === "wizard" || spellOptions.some(({ spell }) => spell.key === "find_familiar")) &&
                <option value="familiar-contact">Contact my familiar</option>}
              {hasEyesOfTheRuneKeeper(character) && <option value="eyes_of_the_rune_keeper">
               Eyes of the Rune Keeper · read writing
              </option>}
              {hasGazeOfTwoMinds(character) && <option value="exploration_gaze">Gaze of Two Minds · borrow senses</option>}
              <option value="secret-sign">Look for a Druidic or Thieves’ Cant sign</option>
             {character.className === "ranger" && character.level >= 3 && <optgroup label="Primeval Awareness">
               {spellSlotCapacity(character).map((_, index) => remainingSlots(character, index + 1) > 0 &&
                 <option key={index} value={`I use Primeval Awareness with a level ${index + 1} spell slot.`}>
                   Primeval Awareness · level {index + 1} slot
                 </option>)}
             </optgroup>}
            {spellOptions.length > 0 && (
              <optgroup label="Cast a spell">
                {spellOptions.map(({ spell, value, slotText, unavailable }) => (
                  <option key={spell.key} disabled={unavailable} value={value}>{spell.name} ({slotText})</option>
                ))}
              </optgroup>
            )}
            {character.skills.length > 0 && (
              <optgroup label="Use a proficient skill">
                {character.skills.map((skill) => (
                  <option key={skill} value={`I use ${SKILL_LABELS[skill]}.`}>{SKILL_LABELS[skill]}</option>
                ))}
              </optgroup>
            )}
            <optgroup label="Use equipment">
              <option value={`I use my ${weapon.name.toLowerCase()}.`}>{weapon.name}</option>
            </optgroup>
          </select>
        </label>
         {readingRunes && <label className="field">
          <span>Visible writing to read</span>
          <input disabled={disabled} value={detail} maxLength={160} required onChange={event => setDetail(event.target.value)} />
        </label>}
         {usingTool && <>
           <label className="field">Tool
             <select name="exploration-tool" defaultValue={toolTraining[0] ?? ""} required disabled={disabled}>
               <option value="">Choose a tool</option>
               {ToolProficiencySchema.options.map(tool => <option key={tool} value={tool}>
                 {tool}{toolTraining.includes(tool) ? " · proficient" : ""}
               </option>)}
             </select>
           </label>
           <label className="field">What do you use it to do?
             <input value={detail} maxLength={160} required disabled={disabled} onChange={event => setDetail(event.target.value)} />
           </label>
         </>}
         {inspiring && <>
           <label className="field">Ally who can hear you
             <input value={detail} maxLength={160} required disabled={disabled} onChange={event => setDetail(event.target.value)} />
           </label>
           <label className="field">Distance to the ally (feet)
             <input name="inspiration-feet" type="number" min={0} max={60} required disabled={disabled} />
           </label>
         </>}
         {contactingFamiliar && <>
          <label className="field">Familiar contact
            <select value={familiarMode} disabled={disabled} onChange={event => setFamiliarMode(event.target.value)}>
              <option value="senses">Use its sight and hearing</option>
              <option value="telepathy">Communicate telepathically</option>
              {familiarVoice && <option value="speak">Speak through it</option>}
            </select>
          </label>
          {!familiarVoice && <label className="field">Distance (feet)
            <input type="number" name="familiar-feet" min={0} max={100} required disabled={disabled} />
          </label>}
          {familiarMode !== "senses" && <label className="field">Words
            <input value={detail} maxLength={160} required disabled={disabled} onChange={event => setDetail(event.target.value)} />
          </label>}
        </>}
          {canUseFamiliar && <label className="field">
            <span>Familiar delivery (optional): distance to your familiar while it touches the target</span>
            <input name="delivery-familiar-feet" type="number" min={0} max={100} disabled={disabled}
              placeholder="Leave blank to touch the target yourself" />
         </label>}
         {(borrowingGaze || readingSecretSign) && <label className="field">
           <span>{borrowingGaze ? "Willing humanoid" : "Where do you look?"}</span>
           <input disabled={disabled} value={detail} maxLength={160} required onChange={event => setDetail(event.target.value)} />
         </label>}
         {readingSecretSign && <label className="field">Sign language
           <select name="secret-language"><option>Druidic</option><option>Thieves’ Cant</option></select>
         </label>}
         {jumping && <>
          <label className="field">Jump type
            <select name="jump-kind" disabled={disabled}>
              <option value="long">Long jump</option><option value="high">High jump</option>
            </select>
          </label>
          <label className="field">Distance (feet)
            <input name="jump-feet" type="number" min={1} max={1000} required disabled={disabled} />
          </label>
          <label className="field">Run-up (feet)
            <input name="jump-run-up" type="number" min={0} max={1000} defaultValue={10} required disabled={disabled} />
          </label>
          {character.className === "monk" && character.level >= 2 && <label className="field">Step of the Wind
            <select name="jump-step" disabled={disabled}>
              <option value="">None</option>
              <option value="dash">Dash · 1 ki</option><option value="disengage">Disengage · 1 ki</option>
            </select>
          </label>}
          <label className="field">Landing
            <input disabled={disabled} value={detail} maxLength={160} required onChange={event => setDetail(event.target.value)} />
          </label>
        </>}
        {selectedSpell && <div className="rule-help-row">
          <span className="small">{selectedSpell.name}</span> <SpellHelp spell={selectedSpell} />
        </div>}
        {selectedSpell && metamagicOptions.length > 0 && <label className="field">Metamagic
          <select value={metamagic ?? ""} disabled={disabled}
            onChange={event => setMetamagic(metamagicOptions.find(option => option === event.target.value))}>
            <option value="">None</option>
            {metamagicOptions.map(option => <option key={option} value={option}
              disabled={!canUseExplorationMetamagic(character, selectedSpell, option)}>{METAMAGIC[option].name} · 1 point</option>)}
          </select>
         </label>}
         {selectedSpell && metamagic === "subtle" && <p className="small">
           {isSubtleCastingUnnoticeable(selectedSpell, metamagic)
             ? "Casting is imperceptible. The spell’s effects can still be noticed."
             : "Verbal and somatic components are removed. Material components still apply."}
         </p>}
         {distantRange !== undefined && <label className="field">Distance to the farthest target (feet)
          <input name="distant-feet" type="number" min={0} max={distantRange} step={1} required disabled={disabled} />
        </label>}
          {explorationDetails && selected && (
            <div key={selected.spell.key}>
            {selected.ritualEligible && (
              <label>
                <input type="checkbox" checked={castingAsRitual} disabled={disabled || (!selected.atWill && selected.slot === undefined)}
                  onChange={(event) => setRitual(event.target.checked)} />
                Cast as a ritual (no slot, {explorationDetails.castingMinutes + 10} min)
              </label>
            )}
             {(explorationDetails.extraMinutesPerSlot || selectedSpell?.key === "create_or_destroy_water" ||
                selectedSpell?.key === "creation" || selectedSpell?.key === "private_sanctum" || selectedSpell?.key === "major_image" ||
                 selectedSpell?.key === "mass_suggestion" || selectedSpell?.key === "planar_binding" ||
                 selectedSpell?.key === "glyph_of_warding" || isSummoningSpell(selected.spell.key) ||
                 selectedSpell?.key === "etherealness" || selectedSpell?.key === "enhance_ability" ||
                 ["animal_friendship", "charm_person", "geas", "modify_memory", "dominate_beast", "dominate_person", "dominate_monster"].includes(selected.spell.key))
                && !castingAsRitual && selected.slots.length > 1 && (
              <label className="field">
                <span>Spell slot</span>
                <select name="slot" disabled={disabled}>
                  {selected.slots.map((level) => <option key={level} value={level}>Level {level}</option>)}
                </select>
              </label>
            )}
            <label className="field">
              <span>{explorationDetails.targetLabel}</span>
              <input disabled={disabled} value={detail} maxLength={160} required onChange={(event) => setDetail(event.target.value)} />
            </label>
             {explorationDetails.spell === "clairvoyance" && <label className="field">
              <span>Sensor sense</span>
              <select name="clairvoyance-sense" disabled={disabled}>
                <option value="seeing">Seeing</option><option value="hearing">Hearing</option>
              </select>
             </label>}
             {questionCount > 0 && <label className="field">
                <span>{questionCount === 1 ? "One question about the next seven days" : questionCount === 3
                  ? "Up to three yes/no questions, one per line" : "Up to five questions, one per line"}</span>
               <textarea name="divination-questions" rows={questionCount} maxLength={questionCount * 161} required disabled={disabled}
                 onInput={(event) => event.currentTarget.setCustomValidity("")} />
             </label>}
             {selectedSpell?.key === "sending" && <>
               <label className="field">
                 <span>Public message (up to 25 words)</span>
                 <input name="sending-message" maxLength={500} pattern="\s*\S+(?:\s+\S+){0,24}\s*" required disabled={disabled} />
               </label>
               <label><input type="checkbox" name="other-plane" disabled={disabled} /> The recipient is on another plane.</label>
             </>}
             {selectedSpell?.key === "create_or_destroy_water" && <>
               <label className="field">
                 <span>Water effect</span>
                 <select value={waterMode} onChange={(event) => setWaterMode(event.target.value)} disabled={disabled}>
                   <option value="create">Create clean water</option><option value="destroy">Destroy water</option>
                   <option value="rain">Make rain</option><option value="clear-fog">Clear fog</option>
                 </select>
               </label>
               {(waterMode === "create" || waterMode === "destroy") && <label className="field">
                 <span>Gallons (10 per slot level)</span>
                 <input name="gallons" type="number" min={0.1} max={90} step="any" required disabled={disabled} />
               </label>}
             </>}
             {selectedSpell?.key === "detect_thoughts" && <label className="field">
               <span>Focus</span>
               <select name="thought-focus" disabled={disabled}>
                 <option value="surface">Read surface thoughts</option><option value="search">Search for thinking creatures</option>
               </select>
             </label>}
             <ConstructionSpellFields spell={selected.spell.key} disabled={disabled} />
              <TravelSpellFields spell={selected.spell.key} disabled={disabled} />
              <InfluenceSpellFields spell={selected.spell.key} disabled={disabled} />
               <EnvironmentSpellFields spell={selected.spell.key} disabled={disabled} />
               <SceneMagicFields key={selected.spell.key} spell={selected.spell.key} disabled={disabled} />
               <SummonSpellFields spell={selected.spell.key} disabled={disabled} />
              <PlanarSpellFields spell={selected.spell.key} disabled={disabled} />
               <RecoverySpellFields spell={selected.spell.key} disabled={disabled} pactChain={hasPactChain(character)} />
            {explorationDetails.spell === "alarm" && <>
              <label className="field">
                <span>Alarm type</span>
                <select name="alarm-mode" disabled={disabled}>
                  <option value="mental">Mental</option><option value="audible">Audible</option>
                </select>
              </label>
              <label className="field"><span>Area width in feet (leave blank for a door or window)</span>
                <input name="alarm-width" type="number" min={1} max={20} disabled={disabled} />
              </label>
              <label className="field"><span>Creatures exempt from the alarm</span>
                <input name="alarm-exceptions" maxLength={160} disabled={disabled} />
              </label>
            </>}
            {explorationDetails.spell === "floating_disk" && <label className="field"><span>Initial cargo weight in pounds</span>
              <input name="cargo-weight" type="number" min={0} max={500} disabled={disabled} />
            </label>}
            {explorationDetails.recipientLimit && <label className="field">
              <span>Willing recipients (up to {explorationDetails.recipientLimit}, separated by commas)</span>
              <input name="recipients" maxLength={explorationDetails.recipientLimit * 82} required disabled={disabled} />
            </label>}
            {explorationDetails.spell === "animal_messenger" && <>
              <label className="field"><span>Destination you have visited</span>
                <input name="destination" maxLength={160} required disabled={disabled} />
              </label>
              <label className="field"><span>Description of the recipient</span>
                <input name="recipient" maxLength={160} required disabled={disabled} />
              </label>
              <label className="field"><span>Public message (up to 25 words)</span>
                <input name="message" maxLength={500} pattern="\s*\S+(?:\s+\S+){0,24}\s*" required disabled={disabled} />
              </label>
            </>}
            {explorationDetails.component && <label>
              <input type="checkbox" required disabled={disabled} /> I have {explorationDetails.component}.
            </label>}
          </div>
        )}
        {explorationSpell && (
          <>
            <label className="field">
              <span>Effect</span>
              <select disabled={disabled} value={selectedEffect ? effectKey : ""} required
                onChange={(event) => setEffect(effects.find((key) => key === event.target.value))}>
                <option value="">Choose an effect</option>
                {effects.map((key) => (
                  <option key={key} value={key}>{EXPLORATION_CANTRIP_EFFECTS[key].label}</option>
                ))}
              </select>
            </label>
             {selectedEffect && <p className="muted small">{distantRange === undefined
               ? `${explorationSpell.range}. ${selectedEffect.rule}` : `Distant Spell: ${distantRange} feet.`}</p>}
             {effectKey !== "weather" && <label className="field">
               <span>Target or effect details</span>
               <input disabled={disabled} value={detail} maxLength={160} required onChange={(event) => setDetail(event.target.value)} />
             </label>}
          </>
        )}
         {sceneMagic && <>
           {selectedSpell?.key === "dispel_magic" && selected && selected.slots.length > 1 && <label className="field">
             <span>Spell slot</span><select name="slot" disabled={disabled}>
               {selected.slots.map((level) => <option key={level} value={level}>Level {level}</option>)}
             </select>
           </label>}
          <label className="field">
            <span>{selectedSpell?.revival ? "Hero to revive and when they died" : selectedSpell?.key === "speak_with_dead" ? "Corpse" : "Target and effect to end"}</span>
            <input disabled={disabled} value={detail} maxLength={160} required onChange={(event) => setDetail(event.target.value)} />
          </label>
          {selectedSpell?.key === "speak_with_dead" && <label className="field">
            <span>Up to five questions, one per line</span>
            <textarea name="corpse-questions" rows={5} maxLength={800} disabled={disabled} required />
          </label>}
           {(selectedSpell?.revival || selectedSpell?.key === "greater_restoration") && <label>
            <input type="checkbox" required disabled={disabled} /> I have {selectedSpell.revival?.component ?? "diamond dust worth 100 gp"}.
           </label>}
           {selectedSpell?.key === "reincarnate" && <label className="field">
             <span>New ancestry (confirm with the DM)</span>
             <select name="reincarnate-lineage" defaultValue="" required disabled={disabled}>
               <option value="" disabled>Choose an ancestry</option>
               {Object.values(LINEAGES).map(({ name }) => <option key={name}>{name}</option>)}
             </select>
           </label>}
        </>}
        <button className="ghost-button" type="submit"
           disabled={disabled || !action || Boolean(explorationSpell && (!selectedEffect || (effectKey !== "weather" && !detail.trim()))) ||
             Boolean((explorationDetails || sceneMagic || readingRunes || usingTool) && !detail.trim())}>Draft action</button>
      </form>
    </details>
  );
}
