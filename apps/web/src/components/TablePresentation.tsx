import { useEffect, useRef, useState } from "react";
import { cue } from "./TableEffects";

const tips = [
  "Describe what you want to do. The Dungeon Master will tell you when to roll.",
  "Tap a highlighted name to revisit its story.",
  "Pin a lead in the Journal to keep it beside the story.",
  "You can pin up to three actions on your character sheet.",
];

export function LoadingTip() {
  const [index, set] = useState(() => Math.floor(Date.now() / 6000) % tips.length);
  useEffect(() => {
    const timer = window.setInterval(() => set(i => (i + 1) % tips.length), 6000);
    return () => window.clearInterval(timer);
  }, []);
  return <p className="loading-tip">{tips[index]}</p>;
}

export function JournalMark({ revision, open }: { revision: number; open: boolean }) {
  const [read, setRead] = useState(revision);
  useEffect(() => { if (open) setRead(revision); }, [open, revision]);
  return !open && read !== revision ? <span className="journal-mark" title="Journal updated" aria-hidden="true" /> : null;
}

export function StageCue({ round, victory, location, level }: { round?: number; victory?: string; location?: string; level?: number }) {
  const previous = useRef({ round, victory, location, level });
  const [title, set] = useState("");
  useEffect(() => {
    const before = previous.current;
    previous.current = { round, victory, location, level };
    if (level && before.level && level > before.level) set(`Level ${level} reached!`);
    else if (round && round !== before.round) {
      set(!before.round ? "Combat begins" : `Round ${round}`);
      cue("round");
    } else if (victory && victory !== before.victory) {
      set("Victory");
      cue("victory");
    } else if (!round && location && location !== before.location) set(location);
  }, [round, victory, location, level]);
  useEffect(() => {
    if (!title) return;
    const timer = window.setTimeout(() => set(""), 1900);
    return () => window.clearTimeout(timer);
  }, [title]);
  return title ? <div key={title} className="stage-cue" aria-hidden="true">{title}</div> : null;
}

export function useStreamControls(enabled: boolean) {
  useEffect(() => {
    if (!enabled) return;
    const root = document.documentElement;
    let timer: number;
    function reveal() {
      root.removeAttribute("data-stream-idle");
      window.clearTimeout(timer);
      timer = window.setTimeout(() => root.setAttribute("data-stream-idle", ""), 5500);
    }
    reveal();
    const events = ["pointermove", "pointerdown", "keydown", "focusin"];
    events.forEach(type => window.addEventListener(type, reveal));
    return () => {
      events.forEach(type => window.removeEventListener(type, reveal));
      window.clearTimeout(timer);
      root.removeAttribute("data-stream-idle");
    };
  }, [enabled]);
}
