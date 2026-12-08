import Brand from "./Brand";

interface Props {
  onHost: () => void;
  onJoin: () => void;
}

export default function Landing({ onHost, onJoin }: Props) {
  return (
    <div className="page landing">
      <header className="topbar">
        <Brand />
        <span className="topbar-note">Local-first · your table, your rules</span>
      </header>

      <main className="landing-main">
        <section className="hero">
          <p className="eyebrow">A tabletop engine with a mind of its own</p>
          <h1>Every world needs a storyteller.</h1>
          <p className="lede">
            The host device runs the Dungeon Master and the game server. Everyone
            else joins from their own phone or laptop with a short code. The DM
            narrates, rolls real dice, tracks initiative, and remembers what
            happened — while each player speaks and hears the story on their own
            device.
          </p>
        </section>

        <section className="role-cards">
          <button className="role-card role-dm" onClick={onHost}>
            <span className="role-kicker">Host device</span>
            <h2>Run a game</h2>
            <p>
              Generate a scenario, get a join code, and open the DM console.
              Watch the party, the battlefield, and every roll.
            </p>
            <span className="role-action">Open the DM console →</span>
          </button>

          <button className="role-card role-player" onClick={onJoin}>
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
