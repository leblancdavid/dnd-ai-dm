import type { Character } from "@dnd/shared";
import { kiRemaining, stunningStrikeDC } from "@dnd/rules-engine";

export default function StunningStrikeControl({ character, flurry, disabled, onStun }: {
  character: Character;
  flurry?: boolean;
  disabled: boolean;
  onStun: () => void;
}) {
  const dc = stunningStrikeDC(character);
  if (dc === null || kiRemaining(character) <= Number(Boolean(flurry))) return null;

  return (
    <button className="ghost-button" type="button" disabled={disabled} onClick={onStun}>
      Stunning Strike and roll damage (1 ki{flurry && " + 1 for Flurry"} · DC {dc} CON)
    </button>
  );
}
