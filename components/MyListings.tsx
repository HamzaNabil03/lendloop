"use client";

import { useMutation, useQuery } from "convex/react";
import { useState } from "react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { ConfirmButton } from "./ConfirmButton";
import { StatusBadge } from "./StatusBadge";
import { ToolForm } from "./ToolForm";
import { useFeedback } from "./useFeedback";

export function MyListings() {
  const listings = useQuery(api.tools.myListings);
  const create = useMutation(api.tools.create);
  const update = useMutation(api.tools.update);
  const remove = useMutation(api.tools.remove);
  const [editing, setEditing] = useState<Id<"tools"> | null>(null);
  const { run, busy, message } = useFeedback();

  return (
    <>
      <h2>List a tool</h2>
      <ToolForm submitLabel="Add listing" onSubmit={(fields) => create(fields)} />

      <h2>My listings</h2>
      {message}
      {listings === undefined ? (
        <p className="muted">Loading your listings…</p>
      ) : listings.length === 0 ? (
        <p className="empty">You have not listed anything yet. Add your first tool above.</p>
      ) : (
        <ul className="list">
          {listings.map((tool) =>
            editing === tool._id ? (
              <li key={tool._id}>
                <ToolForm
                  initial={tool}
                  submitLabel="Save changes"
                  onCancel={() => setEditing(null)}
                  onSubmit={async (fields) => {
                    await update({ toolId: tool._id, ...fields });
                    setEditing(null);
                  }}
                />
              </li>
            ) : (
              <li key={tool._id} className="card">
                <div className="row">
                  <strong className="grow">{tool.name}</strong>
                  <span className="badges">
                    <span className="badge">{tool.category}</span>
                    <StatusBadge status={tool.status} />
                  </span>
                </div>
                <p className="meta">In {tool.condition} condition</p>
                {tool.description && <p className="description">{tool.description}</p>}
                <div className="actions">
                  <button type="button" onClick={() => setEditing(tool._id)}>
                    Edit<span className="visually-hidden"> {tool.name}</span>
                  </button>
                  <ConfirmButton
                    label="Delete"
                    disabled={busy}
                    question={`Delete “${tool.name}”?`}
                    consequence="Neighbors can no longer find it, and open requests for it are declined. This cannot be undone."
                    onConfirm={() =>
                      run(() => remove({ toolId: tool._id }), `“${tool.name}” is deleted.`)
                    }
                  />
                </div>
              </li>
            ),
          )}
        </ul>
      )}
    </>
  );
}
