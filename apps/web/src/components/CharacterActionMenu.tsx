import { useState } from "react";
import { SKILL_LABELS, type Character } from "@dnd/shared";
import { bookRituals, canCastAsRitual, characterSpells, characterWeapon, combatSpellSlotLevels, EXPLORATION_CANTRIP_EFFECTS, hasPactChain, mysticArcanumStatus, SCENE_MAGIC_SPELLS,
   LINEAGES, remainingSlots, spellSlotCapacity, type ExplorationCantripEffect } from "@dnd/rules-engine";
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
  const [waterMode, setWaterMode] = useState("create");
  const ritualOnly = bookRituals(character);
  const spellOptions = [...characterSpells(character), ...ritualOnly]
     .filter(({ key, castingTime }) => !["message", "mass_heal", "spiritual_weapon", "freedom_of_movement"].includes(key) && castingTime !== "reaction")
    .map((spell) => {
      const arcanum = mysticArcanumStatus(character, spell);
      const slots = ritualOnly.includes(spell) ? [] : combatSpellSlotLevels(character, spell);
      const [slot] = slots;
      const ritualEligible = canCastAsRitual(character, spell);
      const unavailable = spell.level > 0 && slot === undefined && !ritualEligible;
      const slotText = arcanum ? `Mystic Arcanum · ${arcanum}`
        : spell.level === 0 ? "cantrip" : slot !== undefined ? `level ${slot} slot` : ritualEligible ? "ritual only" : "no slots left";
      const casting = arcanum ? " using Mystic Arcanum"
        : spell.level > 0 && slot !== undefined ? ` using a level ${slot} slot` : "";
        const value = spell.explorationEffects || spell.ritual || spell.exploration || spell.revival || SCENE_MAGIC_SPELLS.has(spell.key) ? spell.key : spell.key === "prayer_of_healing"
         ? `I spend 10 minutes casting Prayer of Healing${casting} on: ` : `I cast ${spell.name}${casting}.`;
      return { spell, value, slotText, unavailable, slot, slots, ritualEligible };
    });
  const selected = spellOptions.find(({ value }) => value === action);
  const selectedSpell = selected?.spell;
  const explorationDetails = selectedSpell?.ritual ?? selectedSpell?.exploration;
  const questionCount = selectedSpell?.key === "commune" ? 3 : selectedSpell?.key === "divination" ? 1
    : selectedSpell?.key === "contact_other_plane" ? 5 : 0;
  const sceneMagic = selectedSpell && (selectedSpell.revival || SCENE_MAGIC_SPELLS.has(selectedSpell.key));
  const castingAsRitual = Boolean(selected?.ritualEligible && (ritual || selected.slot === undefined));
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
        if (explorationDetails && selected && detail.trim()) {
          const method = castingAsRitual ? "as a ritual" : `using a level ${form.get("slot") ?? selected.slot} slot`;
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
          onChoose(`I cast ${selected.spell.name} ${method}: ${detail.trim()}.${details ? ` ${details}` : ""}`);
        } else if (sceneMagic && selected && detail.trim()) {
          const revival = selected.spell.revival;
          const questions = form.get("corpse-questions");
          const contents = questions && typeof questions === "string" ? ` Questions: ${questions.trim().split(/\r?\n/).filter((line) => line.trim()).join("; ")}` : "";
          const materials = revival?.component ?? (selected.spell.key === "greater_restoration" ? "diamond dust worth 100 gp" : undefined);
           const newLineage = form.get("reincarnate-lineage");
            onChoose(`I cast ${selected.spell.name} using a level ${form.get("slot") ?? selected.slot} slot: ${detail.trim()}.${materials ? ` I have ${materials}.` : ""}${contents}${
             newLineage ? ` The DM-selected new ancestry is ${newLineage}.` : ""}`);
        } else if (!explorationDetails && !explorationSpell && !sceneMagic) onChoose(selection);
        else if (explorationSpell && selectedEffect && detail.trim()) {
          onChoose(`I cast ${explorationSpell.name} to ${selectedEffect.label.toLowerCase()}: ${detail.trim()}`);
        }
      }}>
        <label className="field">
          <span>Choose an action for {character.name}</span>
          <select name="action" disabled={disabled} value={action} onChange={(event) => {
            setAction(event.target.value);
            setEffect(undefined);
            setDetail("");
             setRitual(false);
             setWaterMode("create");
          }}>
             <option value="">Choose a spell, skill, or weapon…</option>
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
        {selectedSpell && <div className="rule-help-row">
          <span className="small">{selectedSpell.name}</span> <SpellHelp spell={selectedSpell} />
        </div>}
        {explorationDetails && selected && (
          <div key={selected.spell.key}>
            {selected.ritualEligible && (
              <label>
                <input type="checkbox" checked={castingAsRitual} disabled={disabled || selected.slot === undefined}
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
            {selectedEffect && <p className="muted small">{explorationSpell.range}. {selectedEffect.rule}</p>}
            <label className="field">
              <span>Target or effect details</span>
              <input disabled={disabled} value={detail} maxLength={160} required onChange={(event) => setDetail(event.target.value)} />
            </label>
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
          disabled={disabled || !action || Boolean(explorationSpell && (!selectedEffect || !detail.trim())) ||
            Boolean((explorationDetails || sceneMagic) && !detail.trim())}>Draft action</button>
      </form>
    </details>
  );
}
