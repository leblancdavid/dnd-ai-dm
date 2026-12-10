import { useEffect, useState } from "react";
import type { PlayerDecisionView } from "@dnd/shared";

export function useDecisionCountdown(timer: PlayerDecisionView["timer"]): number | null {
  const [tick, setTick] = useState<{ timer: NonNullable<typeof timer>; seconds: number } | null>(null);

  useEffect(() => {
    if (!timer || !("endsAt" in timer)) return;
    const started = performance.now();
    const update = () => {
      const seconds = Math.max(0, Math.ceil((timer.endsAt - timer.serverTime - (performance.now() - started)) / 1000));
      setTick((previous) => previous?.timer === timer && previous.seconds === seconds ? previous : { timer, seconds });
    };
    update();
    const interval = window.setInterval(update, 200);
    return () => window.clearInterval(interval);
  }, [timer]);

  if (!timer) return null;
  if ("remainingMs" in timer) return Math.ceil(timer.remainingMs / 1000);
  return tick?.timer === timer ? tick.seconds : Math.max(0, Math.ceil((timer.endsAt - timer.serverTime) / 1000));
}

export default function DecisionCountdown({ seconds, paused }: { seconds: number; paused: boolean }) {
  const time = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
  return (
    <span className="decision-countdown" role="timer">
      {paused ? `Timer paused · ${time} left` : seconds === 0 ? "Time’s up" : `Time left · ${time}`}
    </span>
  );
}
