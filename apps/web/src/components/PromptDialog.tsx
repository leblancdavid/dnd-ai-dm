import { useEffect, useId, useRef, useState, type ReactNode } from "react";

export function useConfirmation() {
  const [pending, set] = useState<{ title: string; detail: string; confirm: () => void }>();
  const ask = (title: string, detail: string, confirm: () => void) => set({ title, detail, confirm });
  const close = () => set(undefined);
  const dialog = pending && <PromptDialog title={pending.title} error={null} onDismiss={close}>
    <p>{pending.detail}</p>
    <div className="confirm-actions">
      <button type="button" className="ghost-button" onClick={close}>Cancel</button>
      <button type="button" className="primary-button" onClick={() => { close(); pending.confirm(); }}>{pending.title}</button>
    </div>
  </PromptDialog>;
  return { ask, dialog, close };
}

export default function PromptDialog({ title, error, children, inline = false, onDismiss, dismissLabel }:
  { title: string; error: string | null; children: ReactNode; inline?: boolean; onDismiss?: () => void; dismissLabel?: string }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const titleId = useId();

  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    heading.current?.focus();
    return () => element?.close();
  }, [inline]);

  const content = (
    <>
      <h2 id={titleId} ref={heading} tabIndex={-1}>{title}</h2>
      {children}
      {error && <p className="form-error" role="alert">{error}</p>}
      {!inline && dismissLabel && onDismiss && (
        <button type="button" className="ghost-button decision-dialog-dismiss" onClick={onDismiss}>{dismissLabel}</button>
      )}
    </>
  );
  return inline ? (
    <section className="panel inline-prompt" aria-labelledby={titleId}>{content}</section>
  ) : (
    <dialog className="decision-dialog" ref={dialog} aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        onDismiss?.();
      }}>
      {content}
    </dialog>
  );
}
