"use client";

import { useMutation, useQuery } from "convex/react";
import { useState, type FormEvent } from "react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { CATEGORIES, MAX_LISTED_TOOLS, type Category } from "@/convex/constants";
import { errorMessage, formatRange, todayIso } from "./format";
import { StatusBadge, TrustedBadge } from "./StatusBadge";

function RequestForm({
  toolId,
  toolName,
  onSent,
  onCancel,
}: {
  toolId: Id<"tools">;
  toolName: string;
  onSent: (range: string) => void;
  onCancel: () => void;
}) {
  const request = useMutation(api.loans.request);
  const [startDate, setStartDate] = useState(todayIso());
  const [endDate, setEndDate] = useState(todayIso());
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setSending(true);
    setError(null);
    try {
      await request({ toolId, startDate, endDate });
      onSent(formatRange(startDate, endDate));
    } catch (cause) {
      setError(errorMessage(cause));
      setSending(false);
    }
  }

  function changeStart(value: string) {
    setStartDate(value);
    // Never leave an end date that the picker itself would refuse.
    if (endDate < value) setEndDate(value);
  }

  return (
    <form onSubmit={handleSubmit} className="request" aria-label={`Request ${toolName}`}>
      <div className="grid">
        <label>
          From
          <input type="date" required autoFocus min={todayIso()} value={startDate}
            onChange={(e) => changeStart(e.target.value)} />
        </label>
        <label>
          Until
          <input type="date" required min={startDate} value={endDate}
            onChange={(e) => setEndDate(e.target.value)} />
        </label>
        <div className="row">
          <button type="submit" className="primary" disabled={sending}>
            {sending ? "Sending…" : "Send request"}
          </button>
          <button type="button" onClick={onCancel}>Cancel</button>
        </div>
      </div>
      {error && <p className="notice" role="alert">{error}</p>}
    </form>
  );
}

export function BrowseTools() {
  const [category, setCategory] = useState<Category | "all">("all");
  const [requesting, setRequesting] = useState<Id<"tools"> | null>(null);
  const [sent, setSent] = useState<string | null>(null);
  const tools = useQuery(api.tools.list, category === "all" ? {} : { category });

  return (
    <>
      <label className="filter">
        Category
        <select value={category} onChange={(e) => setCategory(e.target.value as Category | "all")}>
          <option value="all">All categories</option>
          {CATEGORIES.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
      </label>

      <div role="status">{sent && <p className="notice ok">{sent}</p>}</div>

      {tools === undefined ? (
        <p className="muted">Loading tools…</p>
      ) : tools.length === 0 ? (
        <p className="empty">
          {category === "all"
            ? "No tools yet. List one of yours under My listings."
            : "No tools in this category yet."}
        </p>
      ) : (
        <ul className="list">
          {tools.map((tool) => (
            <li key={tool._id} className="card">
              <div className="row">
                <strong className="grow">{tool.name}</strong>
                <span className="badges">
                  <span className="badge">{tool.category}</span>
                  <StatusBadge status={tool.status} />
                </span>
              </div>
              <p className="meta row">
                <span>
                  In {tool.condition} condition, {tool.isMine ? "listed by you" : `lent by ${tool.ownerName}`}
                </span>
                {tool.ownerTrusted && <TrustedBadge />}
              </p>
              {tool.description && <p className="description">{tool.description}</p>}
              {tool.booked.length > 0 && (
                <p className="meta">
                  Booked {tool.booked.map((b) => formatRange(b.startDate, b.endDate)).join("; ")}
                </p>
              )}
              {!tool.isMine &&
                (requesting === tool._id ? (
                  <RequestForm
                    toolId={tool._id}
                    toolName={tool.name}
                    onCancel={() => setRequesting(null)}
                    onSent={(range) => {
                      setRequesting(null);
                      setSent(
                        `You asked ${tool.ownerName} for “${tool.name}”, ${range}. ` +
                          "The answer will show up under My requests.",
                      );
                    }}
                  />
                ) : (
                  <div className="actions">
                    <button
                      type="button"
                      onClick={() => {
                        setSent(null);
                        setRequesting(tool._id);
                      }}
                    >
                      Request to borrow
                      <span className="visually-hidden"> {tool.name}</span>
                    </button>
                  </div>
                ))}
            </li>
          ))}
        </ul>
      )}
      {tools?.length === MAX_LISTED_TOOLS && (
        <p className="empty">
          Showing the newest {MAX_LISTED_TOOLS}. Choose a category to see others.
        </p>
      )}
    </>
  );
}
