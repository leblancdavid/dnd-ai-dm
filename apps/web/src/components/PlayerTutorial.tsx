import { useEffect, useRef, useState } from "react";
import PromptDialog from "./PromptDialog";
import chapters from "./tutorial.json";
import "./player-tutorial.css";

const label = (time: number) => `${Math.floor(time / 60)}:${String(Math.floor(time % 60)).padStart(2, "0")}`;

export default function PlayerTutorial({ narration = false, compact = false }: { narration?: boolean; compact?: boolean }) {
  const [open, setOpen] = useState(false);
  const [failed, setFailed] = useState(false);
  const [chapter, setChapter] = useState(0);
  const video = useRef<HTMLVideoElement>(null);
  const close = () => {
    video.current?.pause();
    setOpen(false);
  };
  useEffect(() => {
    if (narration) video.current?.pause();
  }, [narration]);
  useEffect(() => {
    if (!open) return;
    const player = video.current;
    return () => player?.pause();
  }, [open]);

  return <>
    <button type="button" aria-haspopup="dialog" className={`tutorial-invite${compact ? " compact" : ""}`}
      onClick={() => { setChapter(0); setFailed(false); setOpen(true); }}>
      <svg aria-hidden="true" viewBox="0 0 42 42">
        <circle cx="21" cy="21" r="19" stroke="currentColor" fill="#19141bc9" />
        <path d="M16 12v18l14-9Z" fill="currentColor" />
      </svg>
      <span><strong>How to play</strong><small>New player tutorial · 5 min</small></span>
    </button>
    {open && <PromptDialog title="Your first adventure" error={null} onDismiss={close}>
      <section className="tutorial-player">
        <button type="button" className="ghost-button tutorial-close" onClick={close}>Close tutorial</button>
        {!failed && <video ref={video} controls playsInline autoPlay={!narration} aria-label="How to play Lorekeeper"
          src="/tutorial/adventure.mp4" onError={() => setFailed(true)}
          onTimeUpdate={event => {
            const time = event.currentTarget.currentTime;
            setChapter(Math.max(0, chapters.filter(c => c.start <= time + .01).length - 1));
          }}>
          <track kind="captions" src="/tutorial/adventure.vtt" srcLang="en" label="English" default />
        </video>}
        {failed ? <p role="status">The video couldn’t play. Read the walkthrough below.</p> :
          <label className="field"><span>Jump to chapter</span>
            <select value={chapter} onChange={event => {
              const next = Number(event.target.value);
              setChapter(next);
              if (video.current) video.current.currentTime = chapters[next].start;
            }}>
              {chapters.map(({ title, start }, i) =>
                <option key={title} value={i}>{label(start)} · {title}</option>)}
            </select>
          </label>}
        <details key={String(failed)} open={failed}>
          <summary>Read the transcript</summary>
          {chapters.map(({ title, text }) => <section key={title}><h3>{title}</h3><p>{text}</p></section>)}
        </details>
      </section>
    </PromptDialog>}
  </>;
}
