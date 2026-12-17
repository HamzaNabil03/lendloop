"use client";

import { useMutation, useQuery } from "convex/react";
import type { ReactNode } from "react";
import { api } from "@/convex/_generated/api";
import { Activity } from "./Activity";
import { formatRange, todayIso } from "./format";
import { StatusBadge, TrustedBadge } from "./StatusBadge";
import { useFeedback } from "./useFeedback";

type Loan = (typeof api.loans.incoming)["_returnType"][number];

function LoanCard({
  loan,
  counterpart,
  trusted = false,
  children,
}: {
  loan: Loan;
  counterpart: string;
  trusted?: boolean;
  children: ReactNode;
}) {
  return (
    <li className="card">
      <div className="row">
        <strong className="grow">{loan.toolName}</strong>
        <span className="badges">
          {loan.overdue && <StatusBadge status="overdue" />}
          <StatusBadge status={loan.status} />
        </span>
      </div>
      <p className="meta row">
        <span>
          {formatRange(loan.startDate, loan.endDate)}, {counterpart}
        </span>
        {trusted && <TrustedBadge />}
      </p>
      <Activity events={loan.activity} />
      {children}
    </li>
  );
}

export function MyRequests() {
  const loans = useQuery(api.loans.myRequests);
  const cancel = useMutation(api.loans.cancel);
  const { run, busy, message } = useFeedback();

  if (loans === undefined) return <p className="muted">Loading your requests…</p>;
  return (
    <>
      {message}
      {loans.length === 0 && (
        <p className="empty">
          You have not asked to borrow anything yet. Pick something under All tools.
        </p>
      )}
      <ul className="list">
        {loans.map((loan) => (
          <LoanCard
            key={loan._id}
            loan={loan}
            counterpart={`from ${loan.counterpartName}`}
            trusted={loan.counterpartTrusted}
          >
            {loan.status === "pending" && (
              <div className="actions">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    run(
                      () => cancel({ loanId: loan._id }),
                      `Your request for “${loan.toolName}” is cancelled.`,
                    )
                  }
                >
                  Cancel request
                  <span className="visually-hidden"> for {loan.toolName}</span>
                </button>
              </div>
            )}
          </LoanCard>
        ))}
      </ul>
    </>
  );
}

export function IncomingRequests() {
  const loans = useQuery(api.loans.incoming);
  const decide = useMutation(api.loans.decide);
  const markReturned = useMutation(api.loans.markReturned);
  const { run, busy, message } = useFeedback();

  if (loans === undefined) return <p className="muted">Loading requests…</p>;
  return (
    <>
      {message}
      {loans.length === 0 && (
        <p className="empty">Nobody has asked for your tools yet.</p>
      )}
      <ul className="list">
        {loans.map((loan) => {
          const expired = loan.endDate < todayIso();
          const what = `“${loan.toolName}” to ${loan.counterpartName}`;
          const hidden = (
            <span className="visually-hidden">
              {" "}
              {loan.toolName} for {loan.counterpartName}
            </span>
          );
          return (
            <LoanCard
              key={loan._id}
              loan={loan}
              counterpart={`requested by ${loan.counterpartName}`}
            >
              {loan.status === "pending" && (
                <>
                  {expired && (
                    <p className="meta">These dates have passed, so it can only be declined.</p>
                  )}
                  <div className="actions">
                    {!expired && (
                      <button
                        type="button"
                        className="primary"
                        disabled={busy}
                        onClick={() =>
                          run(
                            () => decide({ loanId: loan._id, decision: "approved" }),
                            `You are lending ${what}.`,
                          )
                        }
                      >
                        Approve{hidden}
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        run(
                          () => decide({ loanId: loan._id, decision: "declined" }),
                          `You declined to lend ${what}.`,
                        )
                      }
                    >
                      Decline{hidden}
                    </button>
                  </div>
                </>
              )}
              {loan.status === "approved" && (
                <div className="actions">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      run(
                        () => markReturned({ loanId: loan._id }),
                        `“${loan.toolName}” is back and can be borrowed again.`,
                      )
                    }
                  >
                    Mark as returned
                    <span className="visually-hidden"> {loan.toolName}</span>
                  </button>
                </div>
              )}
            </LoanCard>
          );
        })}
      </ul>
    </>
  );
}
