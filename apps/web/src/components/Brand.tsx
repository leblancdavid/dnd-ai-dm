export default function Brand({ compact = false }: { compact?: boolean }) {
  return (
    <div className={`brand ${compact ? "brand-compact" : ""}`}>
      <svg
        className="brand-mark"
        viewBox="0 0 40 44"
        aria-hidden="true"
      >
        <polygon points="20,2 37,12 37,32 20,42 3,32 3,12" />
        <polygon className="brand-mark-inner" points="20,9 31,15 31,29 20,35 9,29 9,15" />
        <path d="M20 2v7m17 3-6 3m6 17-6-3m-11 13v-7M3 32l6-3M3 12l6 3" />
        <text x="20" y="27" textAnchor="middle">
          20
        </text>
      </svg>
      <div className="brand-copy">
        <span className="brand-name">Lorekeeper</span>
        {!compact && <span className="brand-tag">AI Dungeon Master</span>}
      </div>
    </div>
  );
}
