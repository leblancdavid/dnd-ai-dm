import { useState, type FormEvent } from "react";
import { messageSpellWindow, type Character, type ChatMessage, type CombatState } from "@dnd/shared";
import { characterSpells, combatTurn, encounterDistance, spendCombatAction, SPELLS } from "@dnd/rules-engine";
import { api } from "../api";

interface Props {
  token: string;
  character: Character;
  characters: Character[];
  messages: ChatMessage[];
  combat: CombatState | null;
  canAct: boolean;
  disabled: boolean;
}

export default function MessageCantripPanel({ token, character, characters, messages, combat, canAct, disabled }: Props) {
  const [targetId, setTargetId] = useState("");
  const [whisper, setWhisper] = useState("");
  const [replyId, setReplyId] = useState("");
  const [response, setResponse] = useState("");
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);
  const turn = combat ? combatTurn(combat) : undefined;
  const caster = combat?.combatants.find(({ id }) => id === character.id);
  const knowsMessage = characterSpells(character).some(({ key }) => key === "message");
  const targets = characters.filter((target) => {
    if (!target.playerId || target.playerId === character.playerId || target.hp <= 0) return false;
    if (!combat) return true;
    const recipient = combat.combatants.find(({ id }) => id === target.id);
    return Boolean(caster && recipient && !recipient.withdrawn && (encounterDistance(combat, caster, recipient) ?? 0) <= 120);
  });
  const inbox = messages.filter((message) => {
    if (!character.playerId || message.authorId === character.playerId || !message.privateTo?.includes(character.playerId)) return false;
    const window = messageSpellWindow(message);
    if (!window || window.replied) return false;
    if (window.kind === "exploration") return !combat && Date.now() < window.expiresAt;
    if (!combat) return false;
    const senderIndex = combat.combatants.findIndex(({ playerId }) => playerId === message.authorId);
    return senderIndex >= 0 && combat.combatants.some(({ id }) => id === window.marker) &&
      (combat.round === window.round || (combat.round === window.round + 1 && combat.turnIndex < senderIndex));
  });
  const currentTarget = targets.find(({ id }) => id === targetId);
  const replyTo = inbox.find(({ id }) => id === replyId) ?? inbox[0];
  const canCast = canAct && !caster?.rage && character.hp > 0 && (!turn || spendCombatAction(turn, SPELLS.message).ok);

  if ((!knowsMessage || !targets.length) && !inbox.length) return null;

  const send = async (event: FormEvent, kind: "cast" | "reply") => {
    event.preventDefault();
    if (disabled || sending) return;
    setError("");
    setSending(true);
    try {
      if (kind === "cast" && currentTarget && canCast) {
        await api.castMessage(token, { targetId: currentTarget.id, content: whisper, turnId: turn?.id });
        setWhisper("");
      } else if (kind === "reply" && replyTo) {
        await api.replyToMessage(token, replyTo.id, response);
        setResponse("");
      }
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught));
    } finally {
      setSending(false);
    }
  };

  return (
    <details className="panel">
      <summary>Message cantrip{inbox.length ? ` · ${inbox.length} to reply to` : ""}</summary>
      <p className="muted small">Whispers are visible to the sender, recipient, and host.</p>
      {knowsMessage && targets.length > 0 && (
        <form onSubmit={(event) => void send(event, "cast")}>
          <label className="field">
            <span>Whisper to</span>
            <select value={currentTarget?.id ?? ""} onChange={(event) => setTargetId(event.target.value)} required>
              <option value="">Choose a character</option>
              {targets.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
            </select>
          </label>
          <label className="field">
            <span>Whisper</span>
            <textarea value={whisper} onChange={(event) => setWhisper(event.target.value)} maxLength={500} rows={2} required />
          </label>
          <button className="ghost-button" type="submit" disabled={disabled || sending || !currentTarget || !canCast || !whisper.trim()}>
            Cast Message{combat ? " (action)" : ""}
          </button>
        </form>
      )}
      {replyTo && (
        <form onSubmit={(event) => void send(event, "reply")}>
          <label className="field">
            <span>Reply to whisper from</span>
            <select value={replyTo.id} onChange={(event) => {
              setReplyId(event.target.value);
              setResponse("");
            }}>
              {inbox.map(({ id, authorName, content }) => (
                <option key={id} value={id}>{authorName}: {content.slice(0, 60)}</option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>Reply</span>
            <textarea value={response} onChange={(event) => setResponse(event.target.value)} maxLength={500} rows={2} required />
          </label>
          <button className="ghost-button" type="submit" disabled={disabled || sending || !response.trim()}>Whisper reply</button>
        </form>
      )}
      {error && <p role="alert">{error}</p>}
    </details>
  );
}
