import AdventureIllustration from "./AdventureIllustration";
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
          <a className="ghost-button" href="#/rules">Rules wiki</a>
        </div>
      </header>

      <main className="landing-main">
        <section className="hero">
          <div className="hero-copy">
            <p className="eyebrow">An AI Dungeon Master for your party</p>
            <h1>The tale begins <em>at your table.</em></h1>
            <p className="lede">
              Gather your party for a Dungeons &amp; Dragons adventure. Lorekeeper
              narrates the tale, rolls the dice, and remembers where you left off.
            </p>
          </div>
          <AdventureIllustration />
        </section>

        <section className="role-cards" aria-label="Choose how to play">
          <button type="button" className="role-card" onClick={onHost} aria-labelledby="host-title" aria-describedby="host-description">
            <svg className="role-icon" aria-hidden="true" viewBox="0 0 32 32" fill="none" stroke="currentColor">
              <path d="M16 9c-4-3-8-4-13-3v18c5-1 9 0 13 3 4-3 8-4 13-3V6c-5-1-9 0-13 3Zm0 0v18M7 11c2 0 4 1 6 2m-6 3c2 0 4 1 6 2m6-5c2-1 4-2 6-2m-6 7c2-1 4-2 6-2" />
            </svg>
            <span className="role-copy">
              <span className="role-kicker">For the host</span>
              <span className="role-title" id="host-title">Run a game</span>
              <span className="role-description" id="host-description">
                Create a campaign, invite your party, and run the session from the DM console.
              </span>
              <span className="role-action" aria-hidden="true">Open the DM console <span>→</span></span>
            </span>
          </button>

          <button type="button" className="role-card role-player" onClick={onJoin} aria-labelledby="player-title" aria-describedby="player-description">
            <svg className="role-icon" aria-hidden="true" viewBox="0 0 32 32" fill="none" stroke="currentColor">
              <path d="m16 3 11 6v13l-11 7-11-7V9Zm0 0L9 19l18 3M5 9l18 10-7 10m11-20L9 19l7 10M5 22l18-3-7-16" />
            </svg>
            <span className="role-copy">
              <span className="role-kicker">For the players</span>
              <span className="role-title" id="player-title">Join a table</span>
              <span className="role-description" id="player-description">
                Enter the host’s code and create your hero. No install or account needed.
              </span>
              <span className="role-action" aria-hidden="true">Join with a code <span>→</span></span>
            </span>
          </button>
        </section>

        <ol className="how-strip" aria-label="How to get started">
          <li><span aria-hidden="true">I</span><p><strong>Set the stage</strong> The host shares a five-letter code.</p></li>
          <li><span aria-hidden="true">II</span><p><strong>Gather the party</strong> Each player joins on their own device.</p></li>
          <li><span aria-hidden="true">III</span><p><strong>Let the dice decide</strong> Play through a shared, narrated story.</p></li>
        </ol>
      </main>
    </div>
  );
}
