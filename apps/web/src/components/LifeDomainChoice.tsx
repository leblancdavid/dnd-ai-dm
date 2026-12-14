import { useState } from "react";
import type { Character } from "@dnd/shared";
import { api } from "../api";

export default function LifeDomainChoice({ token, character, onError }: {
  token: string;
  character: Character;
  onError: (message: string) => void;
}) {
  const [saving, setSaving] = useState(false);
  const choose = async () => {
    setSaving(true);
    try {
      await api.chooseLifeDomain(token, character.id);
    } catch (error) {
      onError(error instanceof Error ? error.message : String(error));
    } finally {
      setSaving(false);
    }
  };
  return (
    <div className="level-up-choice">
      <p className="small">The Life Domain strengthens your healing spells and grants heavy armor proficiency.</p>
      <button type="button" className="primary-button" disabled={saving} onClick={() => void choose()}>Choose Life Domain</button>
    </div>
  );
}
