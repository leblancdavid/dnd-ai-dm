import { useEffect, useState } from "react";
import { api } from "../api";

interface Props {
  token: string;
  messageId: string;
  hasImage: boolean;
}

export default function SceneIllustration({ token, messageId, hasImage }: Props) {
  const [generating, setGenerating] = useState(false);
  const [generated, setGenerated] = useState(false);
  const [url, setUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const ready = hasImage || generated;

  useEffect(() => {
    if (!ready) return;
    const controller = new AbortController();
    let objectUrl: string | undefined;
    setError(null);
    void api.sceneImage(token, messageId, controller.signal).then((image) => {
      if (controller.signal.aborted) return;
      objectUrl = URL.createObjectURL(image);
      setUrl(objectUrl);
    }).catch(() => {
      if (!controller.signal.aborted) setError("Couldn’t load the scene illustration.");
    });
    return () => {
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [token, messageId, ready]);

  async function illustrate() {
    setGenerating(true);
    setError(null);
    try {
      await api.illustrateScene(token, messageId);
      setGenerated(true);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Couldn’t generate an illustration.");
    } finally {
      setGenerating(false);
    }
  }

  return (
    <div className="scene-illustration">
      {url && (
        <img src={url} alt="AI-generated illustration of the scene described above."
          width={1536} height={1024} decoding="async"
          onError={() => {
            setUrl(null);
            setError("Couldn’t display the scene illustration.");
          }} />
      )}
      {!ready && (
        <button type="button" className="ghost-button" onClick={() => void illustrate()} disabled={generating}>
          {generating ? "Illustrating scene…" : "Illustrate scene"}
        </button>
      )}
      {error && <p className="small muted" role="status">{error}</p>}
    </div>
  );
}
