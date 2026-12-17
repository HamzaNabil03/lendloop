"use client";

import { useMutation, useQuery } from "convex/react";
import Link from "next/link";
import type { ReactNode } from "react";
import { api } from "@/convex/_generated/api";
import { Activity } from "./Activity";
import { ConfirmButton } from "./ConfirmButton";
import { formatRange } from "./format";
import { StatusBadge } from "./StatusBadge";
import { useCurrentUser } from "./useCurrentUser";
import { useFeedback } from "./useFeedback";

/** A titled table that tells loading, empty and filled apart. */
function Section<Row>({
  title,
  columns,
  rows,
  empty,
  children,
}: {
  title: string;
  columns: string[];
  rows: Row[] | undefined;
  empty: string;
  children: (row: Row) => ReactNode;
}) {
  return (
    <section aria-label={title}>
      <h2>{title}</h2>
      {rows === undefined ? (
        <p className="muted">Loading…</p>
      ) : rows.length === 0 ? (
        <p className="empty">{empty}</p>
      ) : (
        // Focusable, so a keyboard can scroll it sideways on a small screen.
        <div className="table-wrap" tabIndex={0} role="group" aria-label={`${title}, table`}>
          <table>
            <thead>
              <tr>
                {columns.map((column) => (
                  <th key={column} scope="col">{column}</th>
                ))}
              </tr>
            </thead>
            <tbody>{rows.map(children)}</tbody>
          </table>
        </div>
      )}
    </section>
  );
}

const EVENT_LABEL: Record<string, string> = {
  "request.created": "New request",
  "request.approved": "Request approved",
  "request.declined": "Request declined",
  "request.cancelled": "Request cancelled",
  "loan.returned": "Tool returned",
};

function Panels() {
  const users = useQuery(api.admin.listUsers);
  const listings = useQuery(api.admin.listListings);
  const loans = useQuery(api.loans.listAll);
  const failed = useQuery(api.admin.listFailedNotifications);
  const setTrusted = useMutation(api.admin.setTrustedLender);
  const removeListing = useMutation(api.tools.remove);
  const redeliver = useMutation(api.admin.redeliverNotification);
  const { run, busy, message } = useFeedback();

  return (
    <>
      <div className="sticky-status">{message}</div>

      <Section
        title="Failed notifications"
        columns={["Message", "Tool", "Reason", "Action"]}
        rows={failed}
        empty="No notification has failed."
      >
        {(row) => (
          <tr key={row._id}>
            <td>{EVENT_LABEL[row.event] ?? row.event}</td>
            <td>{row.toolName}</td>
            <td>{row.error ?? "Unknown"}</td>
            <td>
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  run(
                    () => redeliver({ outboxId: row._id }),
                    `Sending the notification for “${row.toolName}” again.`,
                  )
                }
              >
                Send again
              </button>
            </td>
          </tr>
        )}
      </Section>

      <Section
        title="Lenders"
        columns={["Name", "Email", "Role", "Listings", "Trusted Lender"]}
        rows={users}
        empty="Nobody has signed in yet."
      >
        {(user) => (
          <tr key={user._id}>
            <td>{user.name}</td>
            <td>{user.email}</td>
            <td>{user.role}</td>
            <td>{user.listings}</td>
            <td>
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  run(
                    () => setTrusted({ userId: user._id, trusted: !user.trustedLender }),
                    user.trustedLender
                      ? `${user.name} is no longer a Trusted Lender.`
                      : `${user.name} is now a Trusted Lender.`,
                  )
                }
              >
                {user.trustedLender ? "Remove badge" : "Mark as trusted"}
                <span className="visually-hidden"> for {user.name}</span>
              </button>
            </td>
          </tr>
        )}
      </Section>

      <Section
        title="All listings"
        columns={["Tool", "Category", "Owner", "Action"]}
        rows={listings}
        empty="There are no listings."
      >
        {(tool) => (
          <tr key={tool._id}>
            <td>{tool.name}</td>
            <td>{tool.category}</td>
            <td>{tool.ownerName}</td>
            <td>
              <ConfirmButton
                label="Remove"
                disabled={busy}
                question={`Remove “${tool.name}”?`}
                consequence={`This deletes ${tool.ownerName}'s listing and declines open requests for it. It cannot be undone.`}
                onConfirm={() =>
                  run(() => removeListing({ toolId: tool._id }), `“${tool.name}” is removed.`)
                }
              />
            </td>
          </tr>
        )}
      </Section>

      <Section
        title="All loans"
        columns={["Tool", "Owner", "Borrower", "Dates", "Status", "Automation"]}
        rows={loans}
        empty="Nobody has requested a tool yet."
      >
        {(loan) => (
          <tr key={loan._id}>
            <td>{loan.toolName}</td>
            <td>{loan.ownerName}</td>
            <td>{loan.borrowerName}</td>
            <td className="nowrap">{formatRange(loan.startDate, loan.endDate)}</td>
            <td><StatusBadge status={loan.overdue ? "overdue" : loan.status} /></td>
            <td><Activity events={loan.activity} /></td>
          </tr>
        )}
      </Section>
    </>
  );
}

export function AdminPanel() {
  const me = useCurrentUser();
  if (me === undefined) return <p className="muted">Loading…</p>;
  // Non-admins never mount the admin queries. If they called them anyway,
  // Convex would refuse: the role check is in the functions, not here.
  if (me?.role !== "admin") {
    return (
      <>
        <h1>This page is for admins</h1>
        <p>Your account cannot open it. Your own tools and requests are on the dashboard.</p>
        <Link href="/dashboard" className="button">Go to your dashboard</Link>
      </>
    );
  }
  return (
    <>
      <h1>Admin</h1>
      <Panels />
    </>
  );
}
