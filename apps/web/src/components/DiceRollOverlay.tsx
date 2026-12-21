import { useEffect, useState, type CSSProperties } from "react";
import type { DiceResult } from "../roll-results";
import DieIcon from "./DieIcon";
import ActionIcon from "./ActionIcon";
import { cue } from "./TableEffects";

const tumbleMs = 780;
const resultMs = 3600;
const tumbleFaces = [0.55, 0.08, 0.7, 0.24, 0.9, 0.42, 0.15, 0.78, 0.32];
const overlayTiming = {
  "--dice-tumble-duration": `${tumbleMs}ms`,
  "--dice-result-duration": `${resultMs}ms`,
} as CSSProperties;

function RollEquation({ roll }: { roll: DiceResult }) {
  const { faces, modifier, total, discarded, effectiveFace, mode } = roll;
  return (
    <>
      <span className="dice-equation">
        {effectiveFace === undefined ? faces.join(" + ") : `${faces[0]} → ${effectiveFace}`}
        <span className="dice-modifier">{modifier < 0 ? " − " : " + "}{Math.abs(modifier)}</span>
        {" = "}{roll.rolledTotal !== undefined && `${roll.rolledTotal} → `}<strong>{total}</strong>
      </span>
      {discarded !== undefined && <span className="dice-discarded">{mode} · {discarded} discarded</span>}
      {effectiveFace !== undefined && <span className="dice-discarded">Reliable Talent</span>}
      {roll.rolledTotal !== undefined && <span className="dice-discarded">Indomitable Might</span>}
    </>
  );
}

export default function DiceRollOverlay({ id, rolls, characterName, inline, onSettled, onDismiss }: {
  id: string;
  rolls: DiceResult[];
  characterName?: string;
  inline?: boolean;
  onSettled?: (id: string) => void;
  onDismiss: (id: string) => void;
}) {
  const [reduceMotion] = useState(() => document.documentElement.hasAttribute("data-quiet") || window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  const [settled, setSettled] = useState(reduceMotion);
  const [frame, setFrame] = useState(0);
  const natural = (roll: DiceResult) => roll.sides === 20 && roll.faces.length === 1 && [1, 20].includes(roll.faces[0]) ? roll.faces[0] : undefined;
  const special = rolls.map(natural).find(Boolean);
  useEffect(() => {
    if (!settled) cue("dice");
    else if (special) cue(special === 20 ? "high" : "low");
  }, [settled, special]);

  useEffect(() => {
    const duration = reduceMotion ? 0 : tumbleMs;
    const frames = reduceMotion ? undefined : window.setInterval(() => setFrame((index) => index + 1), 85);
    const land = window.setTimeout(() => {
      window.clearInterval(frames);
      setSettled(true);
      onSettled?.(id);
    }, duration);
    const dismiss = window.setTimeout(() => onDismiss(id), duration + resultMs);
    return () => {
      window.clearInterval(frames);
      window.clearTimeout(land);
      window.clearTimeout(dismiss);
    };
  }, [id, onDismiss, onSettled, reduceMotion]);

  const title = rolls.length === 1 ? rolls[0].label : `${rolls.length} rolls`;
  return (
    <div className={`dice-overlay${inline ? " dice-inline" : ""}${settled ? " dice-overlay-settled" : ""}`} style={overlayTiming}>
      <div className="dice-overlay-title">{characterName ? `${characterName} · ${title}` : title}</div>
      <div className="dice-overlay-result" role="status" aria-atomic="true">
        {rolls.map((roll, index) => {
          const faces = roll.discarded === undefined ? roll.faces : [...roll.faces, roll.discarded];
          return (
            <div className="dice-group" key={index} data-damage={roll.damageType}
              data-natural={settled ? natural(roll) : undefined}>
              <div className="dice-group-heading" aria-hidden="true">
                <span className="dice-type">{roll.damageType && <ActionIcon kind={roll.damageType} />}d{roll.sides}</span>
              </div>
              <div className="dice-stage" aria-hidden="true">
                {faces.map((face, die) => (
                  <DieIcon key={die} sides={roll.sides}
                    className={`dice-piece${settled && die >= roll.faces.length ? " dice-piece-discarded" : ""}`}
                    face={settled ? face : 1 + Math.floor(tumbleFaces[(frame + index * 2 + die * 3) % tumbleFaces.length] * roll.sides)} />
                ))}
              </div>
              {settled ? (
                <>
                  {natural(roll) && <strong className="natural-roll">Natural {natural(roll)}</strong>}
                  <div className="dice-result-label">{roll.label} · {roll.expression}{roll.outcome && ` · ${roll.outcome}`}</div>
                  <RollEquation roll={roll} />
                </>
              ) : <span className="dice-result-label">{rolls.length > 1 ? `${roll.label} · ` : ""}Rolling {faces.length === 1 ? `d${roll.sides}` : `${faces.length}d${roll.sides}`}…</span>}
            </div>
          );
        })}
      </div>
    </div>
  );
}
