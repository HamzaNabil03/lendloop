"use client";

import { useState, type FormEvent } from "react";
import {
  CATEGORIES,
  CONDITIONS,
  MAX_DESCRIPTION_LENGTH,
  MAX_NAME_LENGTH,
  type Category,
  type Condition,
} from "@/convex/constants";
import { useFeedback } from "./useFeedback";

export type ToolFields = {
  name: string;
  category: Category;
  condition: Condition;
  description: string;
};

const EMPTY: ToolFields = {
  name: "",
  category: "power tools",
  condition: "good",
  description: "",
};

export function ToolForm({
  initial,
  submitLabel,
  onSubmit,
  onCancel,
}: {
  initial?: ToolFields;
  submitLabel: string;
  onSubmit: (fields: ToolFields) => Promise<unknown>;
  onCancel?: () => void;
}) {
  // Only the editable fields: `initial` is a whole listing, and Convex refuses
  // arguments it does not know.
  const [fields, setFields] = useState<ToolFields>(
    initial
      ? {
          name: initial.name,
          category: initial.category,
          condition: initial.condition,
          description: initial.description,
        }
      : EMPTY,
  );
  const { run, busy, message } = useFeedback();

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    const done = await run(
      () => onSubmit(fields),
      initial ? "Saved." : `“${fields.name.trim()}” is listed.`,
    );
    if (done && !initial) setFields(EMPTY);
  }

  return (
    <form onSubmit={handleSubmit} className="card">
      <div className="grid">
        <label>
          Name
          <input
            required
            minLength={2}
            maxLength={MAX_NAME_LENGTH}
            value={fields.name}
            onChange={(e) => setFields({ ...fields, name: e.target.value })}
          />
        </label>
        <label>
          Category
          <select
            value={fields.category}
            onChange={(e) => setFields({ ...fields, category: e.target.value as Category })}
          >
            {CATEGORIES.map((category) => (
              <option key={category}>{category}</option>
            ))}
          </select>
        </label>
        <label>
          Condition
          <select
            value={fields.condition}
            onChange={(e) => setFields({ ...fields, condition: e.target.value as Condition })}
          >
            {CONDITIONS.map((condition) => (
              <option key={condition}>{condition}</option>
            ))}
          </select>
        </label>
      </div>
      <label>
        Short description (optional)
        <textarea
          maxLength={MAX_DESCRIPTION_LENGTH}
          value={fields.description}
          onChange={(e) => setFields({ ...fields, description: e.target.value })}
        />
      </label>
      {message}
      <div className="actions">
        <button type="submit" className="primary" disabled={busy}>
          {busy ? "Saving…" : submitLabel}
        </button>
        {onCancel && (
          <button type="button" onClick={onCancel}>
            Cancel
          </button>
        )}
      </div>
    </form>
  );
}
