import { useEffect, useState } from "react";
import {
  getCurrentSession,
  saveSession,
  setCurrentSession,
  type StoredSession,
} from "./session";
import DmHome from "./components/DmHome";
import JoinGame from "./components/JoinGame";
import Landing from "./components/Landing";
import NewCampaign from "./components/NewCampaign";
import TableView from "./components/TableView";

type Route = "landing" | "dm" | "dm-new" | "play" | "table";

function parseRoute(hash: string): Route {
  const path = hash.replace(/^#/, "") || "/";
  if (path.startsWith("/dm/new")) return "dm-new";
  if (path.startsWith("/dm")) return "dm";
  if (path.startsWith("/play")) return "play";
  if (path.startsWith("/table")) return "table";
  return "landing";
}

export default function App() {
  const [hash, setHash] = useState(() => window.location.hash || "#/");

  useEffect(() => {
    const onHashChange = () => setHash(window.location.hash || "#/");
    window.addEventListener("hashchange", onHashChange);
    return () => window.removeEventListener("hashchange", onHashChange);
  }, []);

  const navigate = (path: string) => {
    window.location.hash = path.replace(/^#/, "");
    window.scrollTo({ top: 0 });
  };

  const openSession = (session: StoredSession) => {
    const opened = { ...session, updatedAt: new Date().toISOString() };
    saveSession(opened);
    setCurrentSession(opened.token);
    navigate("#/table");
  };

  const route = parseRoute(hash);

  if (route === "table") {
    const session = getCurrentSession();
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
    return <JoinGame onJoined={openSession} onBack={() => navigate("#/")} />;
  }

  return (
    <Landing
      onHost={() => navigate("#/dm")}
      onJoin={() => navigate("#/play")}
    />
  );
}
