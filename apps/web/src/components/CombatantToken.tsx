import type { Combatant } from "@dnd/shared";
import { partySide } from "@dnd/rules-engine";

export default function CombatantToken({ combatant }: { combatant: Combatant }) {
  const enemy = !partySide(combatant);
  return (
    <svg className="combatant-token" data-enemy={enemy || undefined} viewBox="0 0 32 32"
      aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round">
      <circle cx="16" cy="16" r="14" />
      {enemy ? <path d="M8 9l5 4h6l5-4-2 9-3 5h-6l-3-5z M12 17l2 1m6-1-2 1m-4 5v-2m4 2v-2" />
        : <path d="M16 7l8 4v6c0 4-4 6-8 8-4-2-8-4-8-8v-6z M16 11v9m-4-5h8" />}
    </svg>
  );
}
