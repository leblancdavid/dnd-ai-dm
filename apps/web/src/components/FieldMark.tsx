const marks = {
  place: "M12 21s6-6 6-11a6 6 0 1 0-12 0c0 5 6 11 6 11z M12 12a2 2 0 1 0 0-4 2 2 0 0 0 0 4z",
  person: "M16 8a4 4 0 1 0-8 0 4 4 0 0 0 8 0z M4 21v-2a8 8 0 0 1 16 0v2z",
  clue: "M12 2l2 7 7 3-7 2-2 8-2-8-7-2 7-3z",
  exit: "M4 20V9a5 5 0 0 1 10 0v11 M8 20h12 M11 13h9m-3-3 3 3-3 3",
  cover: "M4 20V7h16v13 M4 11h16 M4 16h16 M9 7v4m6 0v5m-6 0v4",
  rough: "M2 19l6-10 4 7 4-12 6 15z M14 10h4",
  water: "M2 7c4-5 6 5 10 0s6 5 10 0 M2 12c4-5 6 5 10 0s6 5 10 0 M2 17c4-5 6 5 10 0s6 5 10 0",
} as const;

export default function FieldMark({ kind }: { kind: keyof typeof marks }) {
  return (
    <svg className="field-mark" viewBox="0 0 24 24" aria-hidden="true"
      fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
      <path d={marks[kind]} />
    </svg>
  );
}
