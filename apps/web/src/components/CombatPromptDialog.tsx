import { useEffect, useId, useRef, type ReactNode } from "react";

export default function CombatPromptDialog({ title, error, children }:
  { title: string; error: string | null; children: ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const titleId = useId();

  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    heading.current?.focus();
    return () => element?.close();
  }, []);

  return (
    <dialog className="decision-dialog" ref={dialog} aria-labelledby={titleId}
      onCancel={(event) => event.preventDefault()}>
      <h2 id={titleId} ref={heading} tabIndex={-1}>{title}</h2>
      {children}
      {error && <p className="form-error" role="alert">{error}</p>}
    </dialog>
  );
}
