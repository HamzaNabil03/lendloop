const TONE: Record<string, string> = {
  available: "ok",
  approved: "ok",
  reserved: "warn",
  "on loan": "warn",
  pending: "warn",
  overdue: "danger",
};

export function StatusBadge({ status }: { status: string }) {
  return <span className={`badge ${TONE[status] ?? ""}`}>{status}</span>;
}

export function TrustedBadge() {
  return <span className="badge ok">Trusted Lender</span>;
}
