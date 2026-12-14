import { TRACKED_ITEM_GROUPS } from "@dnd/shared";

export default function TrackedItemOptions() {
  return TRACKED_ITEM_GROUPS.map(({ category, label, items }) => (
    <optgroup key={category} label={label}>
      {items.map(({ key, name }) => <option key={key} value={key}>{name}</option>)}
    </optgroup>
  ));
}
