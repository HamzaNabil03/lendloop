"use client";

import { useId, useRef } from "react";

/** A destructive button that asks first, and says what will be lost. */
export function ConfirmButton({
  label,
  question,
  consequence,
  disabled,
  onConfirm,
}: {
  label: string;
  question: string;
  consequence: string;
  disabled?: boolean;
  onConfirm: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const textId = useId();
  return (
    <>
      <button
        type="button"
        className="danger"
        disabled={disabled}
        onClick={() => dialog.current?.showModal()}
      >
        {label}
      </button>
      <dialog ref={dialog} aria-labelledby={titleId} aria-describedby={textId}>
        <h2 id={titleId}>{question}</h2>
        <p id={textId}>{consequence}</p>
        <form method="dialog" className="actions">
          <button type="submit">Keep it</button>
          <button type="submit" className="danger" onClick={onConfirm}>
            {label}
          </button>
        </form>
      </dialog>
    </>
  );
}
