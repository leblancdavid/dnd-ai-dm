import { CHARACTER_GENDERS, CharacterGenderSchema, type CharacterGender } from "@dnd/shared";

interface Props {
  gender?: CharacterGender;
  onChange: (gender: CharacterGender) => void;
  required?: boolean;
}

export function CharacterGenderField({ gender, onChange, required }: Props) {
  return (
    <label className="field">
      <span>Gender</span>
      <select value={gender ?? ""} required={required} onChange={(event) => onChange(CharacterGenderSchema.parse(event.target.value))}>
        <option value="" disabled>{required ? "Choose gender" : "Not set"}</option>
        {CharacterGenderSchema.options.map((option) => {
          const { label, subject, object } = CHARACTER_GENDERS[option];
          return <option key={option} value={option}>{label} ({subject}/{object})</option>;
        })}
      </select>
    </label>
  );
}
