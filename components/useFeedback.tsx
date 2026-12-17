"use client";

import { useState } from "react";
import { errorMessage } from "./format";

/** Runs a mutation, then says what happened: the success, or the refusal. */
export function useFeedback() {
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  async function run(action: () => Promise<unknown>, success: string): Promise<boolean> {
    setFeedback(null);
    setBusy(true);
    try {
      await action();
      setFeedback({ ok: true, text: success });
      return true;
    } catch (cause) {
      setFeedback({ ok: false, text: errorMessage(cause) });
      return false;
    } finally {
      setBusy(false);
    }
  }

  // The live region stays mounted: screen readers only announce changes to a
  // region that already exists.
  const message = (
    <div role="status">
      {feedback && (
        <p className={feedback.ok ? "notice ok" : "notice"}>{feedback.text}</p>
      )}
    </div>
  );
  return { run, busy, message };
}
