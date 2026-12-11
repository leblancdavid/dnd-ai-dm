import { MAX_CHARACTER_PROFILE_LENGTH, type CharacterProfile } from "@dnd/shared";

export function CharacterProfileFields({
  profile,
  onChange,
  onRandomize,
}: {
  profile: CharacterProfile;
  onChange: (profile: CharacterProfile) => void;
  onRandomize?: () => void;
}) {
  return (
    <>
      <p className="muted small">
        Share a sentence or two about what other heroes can see and know. These details appear in the party roster and are read aloud if your hero is there for the campaign opening.
      </p>
      {onRandomize && (
        <div className="stat-method">
          <button type="button" className="chip" onClick={onRandomize}>Random profile</button>
          <p className="muted small">Replaces both fields with suggestions you can edit.</p>
        </div>
      )}
      <label className="field">
        <span>Appearance (optional)</span>
        <textarea
          value={profile.appearance ?? ""}
          onChange={(event) => onChange({ ...profile, appearance: event.target.value })}
          rows={2}
          maxLength={MAX_CHARACTER_PROFILE_LENGTH}
          placeholder="A weathered green cloak frames a face dusted with freckles."
        />
      </label>
      <label className="field">
        <span>Public background (optional)</span>
        <textarea
          value={profile.background ?? ""}
          onChange={(event) => onChange({ ...profile, background: event.target.value })}
          rows={2}
          maxLength={MAX_CHARACTER_PROFILE_LENGTH}
          placeholder="They grew up ferrying travelers across the marsh."
        />
      </label>
    </>
  );
}

export function CharacterProfileDetails({ profile }: { profile?: CharacterProfile }) {
  if (!profile?.appearance?.trim() && !profile?.background?.trim()) return null;
  return (
    <details className="sheet-backstory">
      <summary>Character profile</summary>
      {profile.appearance?.trim() && <p><strong>Appearance:</strong> {profile.appearance.trim()}</p>}
      {profile.background?.trim() && <p><strong>Background:</strong> {profile.background.trim()}</p>}
    </details>
  );
}
