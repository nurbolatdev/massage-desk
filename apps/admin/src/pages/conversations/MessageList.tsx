import { MESSAGE_NOT_DELIVERED, MESSAGES_LABEL, type MessageRow } from "@/lib/data/conversations";
import { cn } from "@/lib/utils";

const BUBBLE_STYLES: Record<MessageRow["author"], string> = {
  client: "border-line bg-surface text-ink",
  bot: "border-on-primary-muted bg-primary-soft text-ink",
  master: "border-primary bg-primary text-surface",
};

/** Messages from the oldest to the newest: the client on the left, replies on the right. */
export function MessageList({ rows }: { rows: readonly MessageRow[] }) {
  return (
    <ol aria-label={MESSAGES_LABEL} className="flex flex-col gap-10">
      {rows.map((row) => (
        <li
          key={row.id}
          className={cn("flex flex-col gap-4", row.author === "client" ? "items-start" : "items-end")}
        >
          {row.day !== null && <span className="self-center text-label text-muted">{row.day}</span>}
          <span className="text-label text-muted">
            {row.authorLabel}
            <span className="sr-only">, {row.time}</span>
          </span>
          <div
            className={cn(
              "max-w-7/10 whitespace-pre-wrap break-words rounded-14 border px-12 py-8 text-body",
              BUBBLE_STYLES[row.author],
            )}
          >
            {row.text}
          </div>
          {row.notDelivered && (
            <p className="max-w-7/10 break-words rounded-14 border border-danger-border bg-danger-soft px-12 py-8 text-body text-danger-strong">
              {MESSAGE_NOT_DELIVERED}
            </p>
          )}
        </li>
      ))}
    </ol>
  );
}
