import { useState, type FormEvent } from "react";
import {
  CAMPAIGN_LENGTHS,
  CAMPAIGN_LENGTH_LABELS,
  CampaignLengthSchema,
  DEFAULT_PARTY_RANGE,
  MAX_CAMPAIGN_PLAYERS,
  MIN_CAMPAIGN_PLAYERS,
} from "@dnd/shared";
import type { StoredSession } from "../session";
import { toStoredSession } from "../session";
import { api } from "../api";
import Brand from "./Brand";

interface Props {
  onCreated: (session: StoredSession) => void;
  onCancel: () => void;
}

const SETTING_IDEAS = [
  "A rain-soaked frontier town",
  "A floating city above an endless storm",
  "A frozen pass between two warring kingdoms",
  "The ruins of a drowned empire",
  "A desert caravan route where the dead walk",
  "A forest that rearranges itself each night",
];

const TONE_IDEAS = [
  "Grim and mysterious",
  "Heroic and hopeful",
  "Whimsical and strange",
  "Darkly comic",
  "Pulpy and adventurous",
  "Quietly haunting",
];

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export default function NewCampaign({ onCreated, onCancel }: Props) {
  const [name, setName] = useState("");
  const [setting, setSetting] = useState(SETTING_IDEAS[0]);
  const [tone, setTone] = useState(TONE_IDEAS[0]);
  const [premise, setPremise] = useState("");
  const [dmName, setDmName] = useState("");
  const [length, setLength] = useState<(typeof CAMPAIGN_LENGTHS)[number]>("one-off");
  const [minPlayers, setMinPlayers] = useState(String(DEFAULT_PARTY_RANGE.min));
  const [maxPlayers, setMaxPlayers] = useState(String(DEFAULT_PARTY_RANGE.max));
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (creating) return;
    const partyRange = { min: Number(minPlayers), max: Number(maxPlayers) };
    if (partyRange.min > partyRange.max) {
      setError("Maximum players must be at least the minimum.");
      return;
    }
    setCreating(true);
    setError(null);
    try {
      const { token, seatCode, state } = await api.createCampaign({
        name: name.trim() || undefined,
        setting: setting.trim(),
        tone: tone.trim(),
        premise: premise.trim() || undefined,
        dmName: dmName.trim() || undefined,
        length,
        partyRange,
      });
      onCreated(toStoredSession(state, token, seatCode));
    } catch (caught) {
      setError(errorMessage(caught));
      setCreating(false);
    }
  };

  return (
    <div className="page form-page">
      <header className="topbar">
        <Brand compact />
        <button type="button" className="ghost-button" onClick={onCancel}>
          ← Back
        </button>
      </header>

      <main className="form-main">
        <form className="form-card campaign-form" onSubmit={(event) => void submit(event)}>
          <p className="eyebrow">New campaign</p>
          <h1>Forge a world</h1>
          <p className="lede small">
            Prepare the whole campaign before play. Review the private plan
            from the host console before sharing the join code.
          </p>

          <label className="field">
            <span>Campaign length</span>
            <select value={length} onChange={(event) => setLength(CampaignLengthSchema.parse(event.target.value))}>
              {CAMPAIGN_LENGTHS.map((option) => (
                <option key={option} value={option}>{CAMPAIGN_LENGTH_LABELS[option]}</option>
              ))}
            </select>
          </label>

          <div className="campaign-party-range">
            <label className="field">
              <span>Minimum players</span>
              <input type="number" min={MIN_CAMPAIGN_PLAYERS} max={MAX_CAMPAIGN_PLAYERS} required
                value={minPlayers} onChange={(event) => setMinPlayers(event.target.value)} />
            </label>
            <label className="field">
              <span>Maximum players</span>
              <input type="number" min={MIN_CAMPAIGN_PLAYERS} max={MAX_CAMPAIGN_PLAYERS} required
                value={maxPlayers} onChange={(event) => setMaxPlayers(event.target.value)} />
            </label>
          </div>
          <p className="muted small">Use the same number for a fixed-size party. The host is excluded.</p>

          <label className="field">
            <span>Campaign name (optional)</span>
            <input
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="Leave blank and the DM will title it"
              maxLength={80}
            />
          </label>

          <label className="field">
            <span>Setting</span>
            <input
              value={setting}
              onChange={(event) => setSetting(event.target.value)}
              list="setting-ideas"
              maxLength={80}
              required
            />
            <datalist id="setting-ideas">
              {SETTING_IDEAS.map((idea) => (
                <option key={idea} value={idea} />
              ))}
            </datalist>
          </label>

          <label className="field">
            <span>Tone</span>
            <input
              value={tone}
              onChange={(event) => setTone(event.target.value)}
              list="tone-ideas"
              maxLength={80}
              required
            />
            <datalist id="tone-ideas">
              {TONE_IDEAS.map((idea) => (
                <option key={idea} value={idea} />
              ))}
            </datalist>
          </label>

          <label className="field">
            <span>Premise or pitch (optional)</span>
            <textarea
              value={premise}
              onChange={(event) => setPremise(event.target.value)}
              rows={3}
              maxLength={500}
              placeholder="A hook, a villain, a place you want to explore…"
            />
          </label>

          <label className="field">
            <span>Your name at the table (optional)</span>
            <input
              value={dmName}
              onChange={(event) => setDmName(event.target.value)}
              placeholder="Dungeon Master"
              maxLength={40}
            />
          </label>

          {error && <p className="form-error" role="alert">{error}</p>}

          <button type="submit" className="primary-button" disabled={creating}>
            {creating ? "Preparing campaign…" : "Generate campaign"}
          </button>
          {creating && (
            <p className="muted small center" role="status">
              Writing the opening and full campaign plan. Longer campaigns can take a few minutes.
            </p>
          )}
        </form>
      </main>
    </div>
  );
}
