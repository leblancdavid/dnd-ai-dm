import { useEffect, useId, useRef, type ReactNode } from "react";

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
