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
            <h1>Every world needs a storyteller.</h1>
            <p className="lede">
              Gather your party around an AI Dungeon Master that narrates the
              adventure, rolls the dice, and keeps track of what happened.
              Host on one device and let everyone else join with a short code.
            </p>
          </div>
          <AdventureIllustration />
        </section>

        <section className="role-cards">
          <button className="role-card" onClick={onHost}>
            <svg className="role-icon" aria-hidden="true" viewBox="0 0 32 32" fill="none" stroke="currentColor">
              <path d="M16 9c-4-3-8-4-13-3v18c5-1 9 0 13 3 4-3 8-4 13-3V6c-5-1-9 0-13 3Zm0 0v18M7 11c2 0 4 1 6 2m-6 3c2 0 4 1 6 2m6-5c2-1 4-2 6-2m-6 7c2-1 4-2 6-2" />
            </svg>
            <span className="role-kicker">Host device</span>
            <h2>Run a game</h2>
            <p>
              Generate a scenario, get a join code, and open the DM console.
              Watch the party, the battlefield, and every roll.
            </p>
            <span className="role-action">Open the DM console →</span>
          </button>

          <button className="role-card role-player" onClick={onJoin}>
            <svg className="role-icon" aria-hidden="true" viewBox="0 0 32 32" fill="none" stroke="currentColor">
              <path d="m16 3 11 6v13l-11 7-11-7V9Zm0 0L9 19l18 3M5 9l18 10-7 10m11-20L9 19l7 10M5 22l18-3-7-16" />
            </svg>
            <span className="role-kicker">Player device</span>
            <h2>Join a table</h2>
            <p>
              Enter the host's code, create a hero, and act when the initiative
              order reaches you. No install, no account.
            </p>
            <span className="role-action">Join with a code →</span>
          </button>
        </section>

        <section className="how-strip">
          <div>
            <span>01</span>
            <p>The host creates a campaign and reads out the five-letter code.</p>
          </div>
          <div>
            <span>02</span>
            <p>Players join, build characters, and see the same living story.</p>
          </div>
          <div>
            <span>03</span>
            <p>The server runs turns; the AI DM rolls, narrates, and tracks combat.</p>
          </div>
        </section>
      </main>
    </div>
  );
}
