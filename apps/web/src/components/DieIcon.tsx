const shapes: Record<number, [string, string]> = {
  4: ["M52 5 100 91 52 104 4 91Z", "M52 5 52 104M4 91 52 77 100 91"],
  6: ["M52 5 96 29 96 79 52 104 8 79 8 29Z", "M8 29 52 54 96 29M52 54V104"],
  8: ["M52 4 93 53 52 104 11 53Z", "M52 4 71 53 52 104 33 53ZM11 53H93"],
  10: ["M52 4 97 45 82 78 52 104 22 78 7 45Z", "M52 4 77 57 52 104 27 57ZM7 45 27 57M97 45 77 57"],
  12: ["M52 4 91 23 102 61 75 100H29L2 61 13 23Z", "M52 22 82 44 70 80H34L22 44ZM52 4V22M102 61 82 44M75 100 70 80M29 100 34 80M2 61 22 44"],
  20: ["M52 4 97 29 97 79 52 104 7 79 7 29Z", "M52 4 81 73 23 73ZM7 29 23 73 7 79M97 29 81 73 97 79M23 73 52 104 81 73"],
};

export default function DieIcon({ sides, face, className }: { sides: number; face?: number; className?: string }) {
  const [outline, facets] = shapes[sides] ?? shapes[sides === 100 ? 10 : 20];
  return (
    <svg className={className} viewBox="0 0 104 108" aria-hidden="true">
      <path className="dice-shell" d={outline} />
      <path className="dice-edges" d={facets} />
      <text x="52" y="62" textAnchor="middle">{face ?? `d${sides}`}</text>
    </svg>
  );
}
