"use client";

import { useSearchParams } from "next/navigation";
import type { KeyboardEvent } from "react";
import { BrowseTools } from "./BrowseTools";
import { IncomingRequests, MyRequests } from "./Loans";
import { MyListings } from "./MyListings";
import { TrustedBadge } from "./StatusBadge";
import { useCurrentUser } from "./useCurrentUser";

const TABS = [
  { id: "browse", label: "All tools", Panel: BrowseTools },
  { id: "listings", label: "My listings", Panel: MyListings },
  { id: "requests", label: "My requests", Panel: MyRequests },
  { id: "incoming", label: "Incoming requests", Panel: IncomingRequests },
] as const;

export function Dashboard() {
  const me = useCurrentUser();
  // The open tab lives in the URL, so reload, back and shared links keep it.
  const requested = useSearchParams().get("tab");
  const current = Math.max(0, TABS.findIndex((tab) => tab.id === requested));

  if (me === undefined) return <p className="muted">Loading your dashboard…</p>;
  if (me === null) {
    return (
      <>
        <h1>Your session could not be confirmed</h1>
        <p>Sign out with the menu at the top, then sign in again.</p>
      </>
    );
  }

  function open(index: number) {
    window.history.pushState(null, "", `?tab=${TABS[index].id}`);
  }

  function handleKeys(event: KeyboardEvent<HTMLDivElement>) {
    const target = {
      ArrowRight: (current + 1) % TABS.length,
      ArrowLeft: (current - 1 + TABS.length) % TABS.length,
      Home: 0,
      End: TABS.length - 1,
    }[event.key];
    if (target === undefined) return;
    event.preventDefault();
    open(target);
    document.getElementById(`tab-${TABS[target].id}`)?.focus();
  }

  const { id, Panel } = TABS[current];
  return (
    <>
      <div className="row">
        <h1>Hello, {me.name.split(" ")[0]}</h1>
        {me.trustedLender && <TrustedBadge />}
      </div>

      <div className="tabs" role="tablist" aria-label="Dashboard sections" onKeyDown={handleKeys}>
        {TABS.map((tab, index) => (
          <button
            key={tab.id}
            id={`tab-${tab.id}`}
            type="button"
            role="tab"
            aria-selected={index === current}
            aria-controls="dashboard-panel"
            tabIndex={index === current ? 0 : -1}
            onClick={() => open(index)}
          >
            {tab.label}
          </button>
        ))}
      </div>

      <div id="dashboard-panel" role="tabpanel" aria-labelledby={`tab-${id}`}>
        <Panel />
      </div>
    </>
  );
}
