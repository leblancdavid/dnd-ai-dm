import Brand from "./Brand";
import ThemeSelect from "./ThemeSelect";

interface Props {
  onHost: () => void;
  onJoin: () => void;
}

export default function Landing({ onHost, onJoin }: Props) {
  return (
    <div className="page landing">
      <header className="topbar">
        <Brand />
        <div className="topbar-actions">
          <ThemeSelect />
          <a className="ghost-button rules-link" href="#/rules">
            <svg width="18" height="18" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6">
              <path d="M12 6Q7 3 2 4v14q5-1 10 2 5-3 10-2V4q-5-1-10 2v14"/>
            </svg> Rules wiki
          </a>
        </div>
      </header>

      <main className="landing-main">
        <section className="hero">
          <div className="hero-copy">
            <p className="eyebrow">Dungeons &amp; Dragons</p>
            <h1>Your adventure <em>begins here.</em></h1>
            <p className="lede">
              You choose what your hero does. Lorekeeper tells the story, rolls the dice, and remembers your journey.
            </p>
          </div>
        </section>

        <h2 className="path-title">Choose your path</h2>
        <section className="role-cards" aria-label="Choose how to play">
          <button type="button" className="role-card" onClick={onHost} aria-labelledby="host-title" aria-describedby="host-description">
            <svg className="role-icon" aria-hidden="true" viewBox="0 0 100 100" stroke="#542619" strokeLinejoin="round" strokeWidth="2">
              <g transform="rotate(-12 50 50)">
                <path fill="#5d2322" d="M20 21Q20 15 28 14H75V86H28Q20 86 20 79Z"/>
                <path fill="#fcd899" d="M74 75V84H29Q20 80 29 75Z"/>
                <path fill="#a53531" d="M21 78Q22 73 29 73H78V12H30Q21 12 21 20Z"/>
                <path fill="#75222a" d="M30 13V73L21 77V19Z"/>
                <path stroke="#f1bd6b" fill="none" d="M35 17H73V68H35ZM21 26L30 23M21 63L30 60M35 28L46 17M62 17L73 28M35 57L46 68M62 68L73 57"/>
                <path fill="#fbc66c" stroke="none" d="M54 21L58 37 69 42 58 46 54 63 50 46 39 42 50 37Z"/>
                <path fill="#488884" d="M54 35L59 42 54 49 49 42Z"/>
                <path fill="#cb3a32" d="M38 78H47V95L42 90 38 95Z"/>
              </g>
            </svg>
            <span className="role-copy">
              <span className="role-kicker">Host</span>
              <span className="role-title" id="host-title">Run a game</span>
              <span className="role-description" id="host-description">
                Start or resume a campaign and invite your party.
              </span>
            </span>
            <span className="role-action" aria-hidden="true"><span>→</span></span>
          </button>

          <button type="button" className="role-card role-player" onClick={onJoin} aria-labelledby="player-title" aria-describedby="player-description">
            <svg className="role-icon" aria-hidden="true" viewBox="0 0 100 100" stroke="#ffda8b" strokeLinejoin="round" strokeWidth="1.5">
              <path fill="#123f4b" stroke="#173640" strokeWidth="5" d="M50 10L86 30V70L50 91 14 70V30Z"/>
              <path fill="#39898c" d="M50 10L86 30 50 25 14 30Z"/>
              <path fill="#24586d" d="M14 30L50 25 26 67 14 70Z"/>
              <path fill="#58b4b2" d="M14 30L50 25 26 67Z"/>
              <path fill="#13324a" d="M86 30L50 25 74 67 86 70Z"/>
              <path fill="#236f78" d="M50 25L74 67H26Z"/>
              <path fill="#1c5061" d="M26 67H74L50 91Z"/>
              <path fill="none" d="M50 10V25M14 30L14 70 50 91 86 70V30L74 67"/>
              <text x="50" y="61" fill="#fff3ca" fontFamily="Georgia,serif" fontWeight="bold" fontSize="19" stroke="none" textAnchor="middle">20</text>
            </svg>
            <span className="role-copy">
              <span className="role-kicker">Player</span>
              <span className="role-title" id="player-title">Join a table</span>
              <span className="role-description" id="player-description">
                Enter your host’s code or return to a saved seat.
              </span>
            </span>
            <span className="role-action" aria-hidden="true"><span>→</span></span>
          </button>
        </section>

        <details className="how-to">
          <summary>New to D&amp;D? How to play</summary>
          <ol className="how-strip" aria-label="How to get started">
          <li><span aria-hidden="true">I</span><p><strong>Set the stage</strong> The host shares a five-letter code.</p></li>
          <li><span aria-hidden="true">II</span><p><strong>Make a hero</strong> Join on your own device. Pick Quick build to get ready in a few choices.</p></li>
          <li><span aria-hidden="true">III</span><p><strong>Take your turn</strong> Pick a suggestion or say what you try. If you need to roll, follow the prompt.</p></li>
          </ol>
        </details>
      </main>
    </div>
  );
}
