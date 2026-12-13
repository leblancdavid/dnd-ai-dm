import { useEffect, useState, type KeyboardEvent } from "react";
import { useDictation } from "../voice";

interface Props {
  disabled?: boolean;
  sending?: boolean;
  placeholder: string;
  hint?: string;
  submitLabel?: string;
  autoFocus?: boolean;
  initialText?: string;
  onSend: (content: string) => Promise<boolean>;
}

export default function Composer({
  disabled = false,
  sending = false,
  placeholder,
  hint,
  submitLabel = "Act",
  autoFocus = false,
  initialText = "",
  onSend,
}: Props) {
  const [text, setText] = useState(initialText);
  const { listening, supported, toggle, stop } = useDictation((transcript) => {
    setText((current) => (current.trim() ? `${current.trim()} ${transcript}` : transcript).slice(0, 2000));
  });

  useEffect(() => {
    if (disabled || sending) stop();
  }, [disabled, sending, stop]);

  const submit = async () => {
    const content = text.trim();
    if (!content || disabled || sending) return;
    const accepted = await onSend(content);
    if (accepted) setText("");
  };

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      void submit();
    }
  };

  return (
    <div className={`composer${disabled ? " composer-disabled" : ""}`}>
      <textarea
        autoFocus={autoFocus}
        value={text}
        onChange={(event) => setText(event.target.value)}
        onKeyDown={onKeyDown}
        placeholder={placeholder}
        rows={3}
        maxLength={2000}
        disabled={disabled}
        aria-label="What do you do?"
      />
      <div className="composer-actions">
        <div className="composer-left">
          {supported && (
            <button
              type="button"
              className={`mic-button${listening ? " listening" : ""}`}
              onClick={toggle}
              disabled={disabled || sending}
              title={listening ? "Stop dictation" : "Dictate your action"}
            >
              <span className="mic-dot" aria-hidden="true" />
              {listening ? "Listening…" : "Speak"}
            </button>
          )}
          {hint && <span className="composer-hint">{hint}</span>}
        </div>
        <button
          type="button"
          className="send-button"
          onClick={() => void submit()}
          disabled={disabled || sending || text.trim().length === 0}
        >
          {sending ? "Sending…" : submitLabel}
          <span aria-hidden="true"> ↵</span>
        </button>
      </div>
    </div>
  );
}
