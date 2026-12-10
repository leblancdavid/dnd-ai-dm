import { useEffect, useState } from "react";
import type { ChatGptModelSettings } from "@dnd/shared";
import { api } from "../api";

const modelDescriptions: Record<string, string> = {
  "gpt-6.1-terra": "Fast live play",
  "gpt-6-luna": "Lightweight",
  "gpt-6.2-sol": "More capable",
};

export default function ChatGptModelPicker({ modeKnown = false }: { modeKnown?: boolean }) {
  const local = ["127.0.0.1", "localhost"].includes(window.location.hostname);
  const [visible, setVisible] = useState(modeKnown);
  const [settings, setSettings] = useState<ChatGptModelSettings | null>();
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState("");

  useEffect(() => {
    let active = true;
    const load = async () => {
      if (!modeKnown && (await api.health()).mode !== "chatgpt") return;
      if (!active) return;
      setVisible(true);
      if (!local) return;
      const data = await api.chatGptModels();
      if (active) setSettings(data);
    };
    void load().catch((error) => {
      if (active) setNotice(error instanceof Error ? error.message : "Could not load ChatGPT models.");
    });
    return () => { active = false; };
  }, [local, modeKnown]);

  if (!visible) return null;

  const recommended = settings?.models.find(({ slug }) => slug === settings.recommendedModel);
  const saved = settings?.models.find(({ slug }) => slug === settings.savedModel);
  const effective = settings?.models.find(({ slug }) => slug === settings.effectiveModel);

  const choose = async (model: string) => {
    if (!settings) return;
    setSaving(true);
    setNotice("");
    try {
      setSettings(await api.setChatGptModel(settings.clientId, model || null));
      setNotice("Model preference saved.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Could not save the model preference.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="panel">
      <header className="panel-head"><h2>ChatGPT model</h2></header>
      {!local ? (
        <p className="muted">Change this setting from the computer running Lorekeeper.</p>
      ) : settings === null ? (
        <p className="muted">Connect your ChatGPT plan from the host console to choose a model.</p>
      ) : settings ? (
        <>
          <p className="muted">This preference is saved for the connected account and applies to new DM replies, campaign generation, and recaps.</p>
          {settings.environmentOverride ? (
            <p>Using {effective?.name ?? settings.effectiveModel}. The host’s <code>CHATGPT_MODEL</code> setting overrides the picker.</p>
          ) : settings.models.length ? (
            <label className="field">
              <span>Dungeon Master model</span>
              <select value={saved?.slug ?? ""} disabled={saving} onChange={(event) => void choose(event.target.value)}>
                <option value="">Automatic{recommended ? ` — ${recommended.name} (recommended)` : ""}</option>
                {settings.models.map(({ slug, name }) => (
                  <option key={slug} value={slug}>
                    {name}{Object.hasOwn(modelDescriptions, slug) ? ` — ${modelDescriptions[slug]}` : ""}
                  </option>
                ))}
              </select>
            </label>
          ) : (
            <p className="muted">The connected account has no models available.</p>
          )}
          {settings.savedModel && !saved && !settings.environmentOverride && (
            <p className="muted">Your saved model is unavailable. Automatic selection is active.</p>
          )}
        </>
      ) : !notice ? <p role="status" className="muted">Loading ChatGPT models…</p> : null}
      {notice && <p role="status" className="muted">{notice}</p>}
    </section>
  );
}
