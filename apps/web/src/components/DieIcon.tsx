import { useId } from "react";

interface DieShape {
  outline: string;
  front: string;
  light: string;
  shade: string;
  seams: string;
  label: [x: number, y: number];
}

const shapes: Record<number, DieShape> = {
  2: {
    outline: "M7 45a45 33 0 0 1 90 0v12a45 33 0 0 1-90 0Z",
    front: "M13 45a39 27 0 1 0 78 0a39 27 0 1 0-78 0Z",
    light: "M7 45a45 33 0 0 1 90 0h-6a39 27 0 0 0-78 0Z",
    shade: "M7 45a45 33 0 0 0 90 0v12a45 33 0 0 1-90 0Z",
    seams: "M7 45a45 33 0 0 0 90 0M13 45a39 27 0 1 0 78 0a39 27 0 1 0-78 0ZM25 71v12M42 77v12M62 77v12M79 71v12",
    label: [52, 45],
  },
  4: {
    outline: "M46 5 98 82 77 99 6 88Z",
    front: "M46 5 77 99 6 88Z",
    light: "M46 5 53 42 6 88Z",
    shade: "M46 5 98 82 77 99Z",
    seams: "M46 5 77 99",
    label: [45, 71],
  },
  6: {
    outline: "M49 6 95 26 95 76 55 100 9 79 9 29Z",
    front: "M9 29 55 49 55 100 9 79Z",
    light: "M49 6 95 26 55 49 9 29Z",
    shade: "M95 26 95 76 55 100 55 49Z",
    seams: "M9 29 55 49 95 26M55 49V100",
    label: [32, 65],
  },
  8: {
    outline: "M52 4 96 53 52 102 8 53Z",
    front: "M52 4 72 57 8 53Z",
    light: "M52 4 96 53 72 57Z",
    shade: "M8 53 72 57 96 53 52 102Z",
    seams: "M8 53 72 57 96 53M52 4 72 57 52 102",
    label: [47, 39],
  },
  10: {
    outline: "M52 4 97 44 84 73 52 102 20 73 7 44Z",
    front: "M52 4 76 55 52 102 28 55Z",
    light: "M52 4 28 55 7 44Z",
    shade: "M7 44 28 55 52 102 20 73ZM76 55 97 44 84 73 52 102Z",
    seams: "M52 4 76 55 52 102 28 55ZM7 44 28 55M76 55 97 44",
    label: [52, 54],
  },
  12: {
    outline: "M37 6H67L92 24 101 58 82 88 52 101 22 88 3 58 12 24Z",
    front: "M52 21 85 44 72 81H32L19 44Z",
    light: "M12 24 37 6H67L92 24 85 44 52 21 19 44Z",
    shade: "M3 58 19 44 32 81H72L85 44 101 58 82 88 52 101 22 88Z",
    seams: "M52 21 85 44 72 81H32L19 44ZM37 6 52 21 67 6M12 24 19 44 3 58M92 24 85 44 101 58M22 88 32 81M72 81 82 88",
    label: [52, 55],
  },
  20: {
    outline: "M52 4 96 27 96 77 52 102 8 77 8 27Z",
    front: "M52 22 82 74H22Z",
    light: "M8 27 52 4 96 27 52 22ZM8 27 52 22 22 74Z",
    shade: "M8 27 22 74 8 77ZM96 27 96 77 82 74ZM22 74H82L52 102Z",
    seams: "M52 22 82 74H22ZM52 4V22L8 27 22 74 8 77M52 22 96 27 82 74 96 77M22 74 52 102 82 74",
    label: [52, 56],
  },
  100: {
    outline: "M52 4 89 26 101 47 91 69 52 102 13 69 3 47 15 26Z",
    front: "M52 15 87 49 52 91 17 49Z",
    light: "M52 4 89 26 101 47 87 49 52 15 17 49 3 47 15 26Z",
    shade: "M3 47 17 49 52 91 87 49 101 47 91 69 52 102 13 69Z",
    seams: "M52 15 87 49 52 91 17 49ZM52 4V15M3 47 17 49M87 49 101 47M52 91V102M43 32H61M39 37H65M39 67H65M43 72H61",
    label: [52, 52],
  },
};

const customShape: DieShape = {
  outline: "M30 8H74L98 31V75L74 98H30L6 75V31Z",
  front: "M34 18H70L88 36V70L70 88H34L16 70V36Z",
  light: "M6 31 30 8H74L98 31 88 36 70 18H34L16 36Z",
  shade: "M6 75 16 70 34 88H70L88 70 98 75 74 98H30Z",
  seams: "M34 18H70L88 36V70L70 88H34L16 70V36ZM6 31 16 36M98 31 88 36M6 75 16 70M98 75 88 70",
  label: [52, 53],
};

export default function DieIcon({ sides, face, className }: { sides: number; face?: number; className?: string }) {
  const gradient = useId();
  const shape = shapes[sides] ?? customShape;
  const [x, y] = shape.label;
  const label = face === undefined ? `d${sides}` : String(face);
  const narrowFace = sides === 4 || sides === 8 || sides === 10 || sides === 20;
  const fontSize = Math.min(34, (narrowFace ? 70 : 88) / label.length);

  return (
    <svg className={className} data-die={sides} viewBox="0 0 104 108" aria-hidden="true">
      <defs>
        <linearGradient id={gradient} x2="0.8" y2="1">
          <stop className="dice-gradient-light" />
          <stop className="dice-gradient-dark" offset="1" />
        </linearGradient>
      </defs>
      <path d={shape.outline} fill={`url(#${gradient})`} />
      <path className="dice-facet-front" d={shape.front} />
      <path className="dice-facet-light" d={shape.light} />
      <path className="dice-facet-dark" d={shape.shade} />
      <path className="dice-seams" d={shape.seams} />
      <path className="dice-rim" d={shape.outline} />
      <text x={x} y={y} dy=".34em" textAnchor="middle" fontSize={fontSize}>{label}</text>
    </svg>
  );
}
