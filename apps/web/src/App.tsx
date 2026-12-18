import { lazy, Suspense, useEffect, useState } from "react";
import {
  getCurrentSession,
  saveSession,
  setCurrentSession,
  watchTabSession,
  type StoredSession,
} from "./session";
import Brand from "./components/Brand";
import Landing from "./components/Landing";
import ThemeSelect from "./components/ThemeSelect";

const DmHome = lazy(() => import("./components/DmHome"));
const JoinGame = lazy(() => import("./components/JoinGame"));
const NewCampaign = lazy(() => import("./components/NewCampaign"));
const TableView = lazy(() => import("./components/TableView"));
const RulesReference = lazy(() => import("./components/RulesReference"));

type Route = "landing" | "dm" | "dm-new" | "play" | "table" | "rules";

function parseRoute(hash: string): Route {
  const path = hash.replace(/^#/, "") || "/";
  if (path.startsWith("/dm/new")) return "dm-new";
  if (path.startsWith("/dm")) return "dm";
  if (path.startsWith("/play")) return "play";
  if (path.startsWith("/table")) return "table";
  if (/^\/rules(?:[/?]|$)/.test(path)) return "rules";
  return "landing";
}

export default function App() {
  const [{ hash, revision }, setLocation] = useState(() => ({ hash: window.location.hash || "#/", revision: 0 }));
  const [session, setSession] = useState<StoredSession | null | undefined>(
    () => getCurrentSession() ? undefined : null,
  );

  useEffect(
    () => watchTabSession(() => setSession(getCurrentSession())),
    [],
  );

  useEffect(() => {
    const onHashChange = () => {
      const stored = getCurrentSession();
      setLocation(({ revision }) => ({ hash: window.location.hash || "#/", revision: revision + 1 }));
      setSession((previous) => previous === undefined ? previous : stored);
    };
    window.addEventListener("hashchange", onHashChange);
    return () => window.removeEventListener("hashchange", onHashChange);
  }, []);

  const navigate = (path: string) => {
    window.location.hash = path.replace(/^#/, "");
    window.scrollTo({ top: 0 });
  };

  const openSession = (selected: StoredSession) => {
    const opened = { ...selected, updatedAt: new Date().toISOString() };
    saveSession(opened);
    setCurrentSession(opened.token);
    setSession(opened);
    navigate("#/table");
  };

  const route = parseRoute(hash);
  if (route === "rules") {
    return <Suspense fallback={<main className="loading-main" role="status">Loading the rules wiki…</main>}><RulesReference key={revision} hash={hash} /></Suspense>;
  }

  if (session === undefined) {
    return (
      <div className="page loading-page">
        <header className="topbar">
          <Brand compact />
          <ThemeSelect />
        </header>
        <main className="loading-main">
          <h1>Restoring your seat…</h1>
        </main>
      </div>
    );
  }

  if (route === "table") {
    if (!session) {
      return <JoinGame onJoined={openSession} onBack={() => navigate("#/")} />;
    }
    return (
      <TableView
        key={session.token}
        session={session}
        onLeave={() => navigate("#/")}
      />
    );
  }

  if (route === "dm-new") {
    return (
      <NewCampaign
        onCreated={openSession}
        onCancel={() => navigate("#/dm")}
      />
    );
  }

  if (route === "dm") {
    return (
      <DmHome
        onNew={() => navigate("#/dm/new")}
        onOpen={openSession}
        onBack={() => navigate("#/")}
      />
    );
  }

  if (route === "play") {
    return <JoinGame key={hash} onJoined={openSession} onBack={() => navigate("#/")} />;
  }

  return (
    <Landing
      onHost={() => navigate("#/dm")}
      onJoin={() => navigate("#/play")}
    />
  );
}
