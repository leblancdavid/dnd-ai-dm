import { useEffect, useState } from "react";
import { api } from "../api";

interface Props {
  token: string;
  messageId: string;
}

export function IllustratePassage({ token, messageId }: Props) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function illustrate() {
    setPending(true);
    setError(null);
    try {
      await api.illustratePassage(token, messageId);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Couldn’t illustrate this passage.");
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="scene-illustration">
      <button type="button" className="ghost-button small-button" disabled={pending} onClick={() => void illustrate()}>
        {pending ? "Illustrating…" : "Illustrate passage"}
      </button>
      {error && <p className="small" role="alert">{error}</p>}
    </div>
  );
}

export default function SceneIllustration({ token, messageId }: Props) {
  const [url, setUrl] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    let objectUrl: string | undefined;
    void api.sceneImage(token, messageId, controller.signal).then((image) => {
      if (controller.signal.aborted) return;
      objectUrl = URL.createObjectURL(image);
      setUrl(objectUrl);
    }).catch(() => {});
    return () => {
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [token, messageId]);

  return url && (
    <div className="scene-illustration" hidden={!loaded}>
      <img src={url} alt="AI-generated illustration of the scene described above."
        width={1536} height={1024} decoding="async"
        onLoad={() => setLoaded(true)} onError={() => setUrl(null)} />
    </div>
  );
}
