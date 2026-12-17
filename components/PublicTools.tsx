"use client";

import { usePreloadedQuery, useQuery, type Preloaded } from "convex/react";
import { api } from "@/convex/_generated/api";

type Tools = (typeof api.tools.listPublic)["_returnType"];

/** Read-only list for visitors: tool name and category, nothing else. */
function ToolNames({ tools }: { tools: Tools }) {
  if (tools.length === 0) {
    return <p className="empty">No tools are available right now. Be the first to list one.</p>;
  }
  return (
    <ul className="list">
      {tools.map((tool, index) => (
        <li key={`${tool.name}-${index}`} className="card row">
          <span className="grow">{tool.name}</span>
          <span className="badge">{tool.category}</span>
        </li>
      ))}
    </ul>
  );
}

export function PreloadedPublicTools({
  preloaded,
}: {
  preloaded: Preloaded<typeof api.tools.listPublic>;
}) {
  return <ToolNames tools={usePreloadedQuery(preloaded)} />;
}

export function PublicTools() {
  const tools = useQuery(api.tools.listPublic);
  if (tools === undefined) return <p className="muted">Loading tools…</p>;
  return <ToolNames tools={tools} />;
}
