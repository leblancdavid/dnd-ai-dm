import { useEffect, useId, useRef, type ReactNode } from "react";

export default function PromptDialog({ title, error, children, inline = false }:
  { title: string; error: string | null; children: ReactNode; inline?: boolean }) {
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
    </>
  );
  return inline ? (
    <section className="panel inline-prompt" aria-labelledby={titleId}>{content}</section>
  ) : (
    <dialog className="decision-dialog" ref={dialog} aria-labelledby={titleId}
      onCancel={(event) => event.preventDefault()}>
      {content}
    </dialog>
  );
}
