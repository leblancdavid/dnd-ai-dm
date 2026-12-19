const marks = {
  Story: "M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14",
  History: "M3 11a9 9 0 1 1 2 7M3 5v6h6m3-4v6l4 2",
  Character: "M12 3l9 4-2 10-7 5-7-5L3 7zM8 10l4 4 4-4",
  Journal: "M5 3h14v18H5zM8 3v18m4-13h4m-4 4h4",
  Settings: "M3 6h7m4 0h7M3 12h12m4 0h2M3 18h3m4 0h11M10 4h4v4h-4zM15 10h4v4h-4zM6 16h4v4H6z",
  Combat: "M3 3l4 1 13 16M21 3l-4 1L4 20m-1-6 6 6m6 0 6-6",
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
