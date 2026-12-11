import { useEffect, useState } from "react";
import type { DiceResult } from "../roll-results";

const tumbleMs = 780;
const resultMs = 3600;
const tumbleFaces = [0.55, 0.08, 0.7, 0.24, 0.9, 0.42, 0.15, 0.78, 0.32];

function RollEquation({ roll }: { roll: DiceResult }) {
  const { faces, modifier, total, discarded, mode } = roll;
  return (
    <>
      <span className="dice-equation">
        {faces.join(" + ")}
        <span className="dice-modifier">{modifier < 0 ? " − " : " + "}{Math.abs(modifier)}</span>
        {" = "}<strong>{total}</strong>
      </span>
      {discarded !== undefined && <span className="dice-discarded">{mode} · {discarded} discarded</span>}
    </>
  );
}

export default function DiceRollOverlay({ id, rolls, onDismiss }: {
  id: string;
  rolls: DiceResult[];
  onDismiss: (id: string) => void;
}) {
  const [reduceMotion] = useState(() => window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  const [settled, setSettled] = useState(false);
  const [frame, setFrame] = useState(0);
  const [primary, ...extra] = rolls;

  useEffect(() => {
    const duration = reduceMotion ? 0 : tumbleMs;
    const frames = reduceMotion ? undefined : window.setInterval(() => setFrame((index) => index + 1), 85);
    const land = window.setTimeout(() => {
      window.clearInterval(frames);
      setSettled(true);
    }, duration);
    const dismiss = window.setTimeout(() => onDismiss(id), duration + resultMs);
    return () => {
      window.clearInterval(frames);
      window.clearTimeout(land);
      window.clearTimeout(dismiss);
    };
  }, [id, onDismiss, reduceMotion]);

  const face = settled ? primary.faces[0] : 1 + Math.floor(tumbleFaces[frame % tumbleFaces.length] * primary.sides);
  return (
    <div className={`dice-overlay${settled ? " dice-overlay-settled" : ""}`}>
      <div className="dice-overlay-title">{primary.label}</div>
      <div className="dice-stage" aria-hidden="true">
        <svg className="dice-piece" viewBox="0 0 104 108">
          <path className="dice-shell" d="M52 4 97 29 97 79 52 104 7 79 7 29Z" />
          <path className="dice-facet-light" d="M52 4 7 29 23 73ZM52 4 81 73 97 29Z" />
          <path className="dice-facet-dark" d="M7 79 23 73 52 104ZM97 79 81 73 52 104Z" />
          <path className="dice-facet-front" d="M52 16 81 73 23 73Z" />
          <path className="dice-edges" d="M52 4 52 16 7 29 23 73 7 79M52 16 97 29 81 73 97 79M23 73 52 104 81 73" />
          <text x="52" y="62" textAnchor="middle">{face}</text>
        </svg>
      </div>
      <div className="dice-overlay-result" role="status" aria-atomic="true">
        {settled ? (
          <>
            <div className="dice-result-label">{primary.label} · {primary.expression}</div>
            <RollEquation roll={primary} />
            {extra.length > 0 && (
              <div className="dice-extra">
                {extra.slice(0, 2).map((roll, index) => (
                  <div key={index}>
                    <span className="dice-result-label">{roll.label} · {roll.expression}</span>
                    <RollEquation roll={roll} />
                  </div>
                ))}
                {extra.length > 2 && <small>More rolls in the story log</small>}
              </div>
            )}
          </>
        ) : <span className="dice-result-label">Rolling d{primary.sides}…</span>}
      </div>
    </div>
  );
}
