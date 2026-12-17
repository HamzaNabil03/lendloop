import { timeAgo } from "./format";

type Event = {
  kind: "request_notification" | "overdue_reminder";
  status: "sent" | "failed";
  channel: string | null;
  at: number;
};

const LABEL: Record<Event["kind"], string> = {
  request_notification: "Notification",
  overdue_reminder: "Reminder",
};

/** "Reminder sent by email 2 days ago": what the n8n workflows did. */
export function Activity({ events }: { events: Event[] }) {
  if (events.length === 0) return null;
  return (
    <ul className="activity small muted">
      {events.map((event) => (
        <li key={`${event.kind}-${event.at}`} className={event.status === "failed" ? "failed" : ""}>
          {LABEL[event.kind]} {event.status === "sent" ? "sent" : "failed"}
          {event.channel ? ` by ${event.channel}` : ""} {timeAgo(event.at)}
        </li>
      ))}
    </ul>
  );
}
