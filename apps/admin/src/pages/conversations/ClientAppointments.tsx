import { useId } from "react";
import { RefreshCw } from "lucide-react";

import { icon } from "@/components/icon";
import { Button } from "@/components/ui/button";
import {
  APPOINTMENTS_LOAD_FAILED,
  APPOINTMENTS_NONE,
  APPOINTMENTS_NO_UPCOMING,
  APPOINTMENTS_OFFLINE,
  APPOINTMENTS_TITLE,
  appointmentWhen,
  moreAppointmentsLabel,
  upcomingAppointments,
} from "@/lib/data/clientVisits";
import { blockView } from "@/lib/data/clients";
import { useClientAppointments } from "@/lib/data/hooks";
import { RETRY_LABEL } from "@/lib/data/rescheduleTime";
import { useNow } from "@/lib/useNow";

/** More would push the messages off a low window. */
const SHOWN = 2;

type ClientAppointmentsProps = {
  clientId: string;
  today: string | undefined;
};

/** The client's nearest appointments, a few lines above the messages. */
export function ClientAppointments({ clientId, today }: ClientAppointmentsProps) {
  const headingId = useId();
  const now = useNow();
  // A failed refresh is not shown: the messages already report trouble with the connection.
  const query = useClientAppointments(clientId);
  const view = blockView({
    hasData: query.data !== undefined,
    error: query.error,
    paused: query.fetchStatus === "paused",
  });
  const upcoming = upcomingAppointments(query.data ?? [], now);

  return (
    // Capped and scrollable, so a large font or a long service name leaves room for the reply.
    <section
      aria-labelledby={headingId}
      tabIndex={0}
      className="max-h-1/4 shrink-0 overflow-y-auto border-b border-line px-20 py-10 -outline-offset-3"
    >
      <h3 id={headingId} className="text-secondary text-muted">
        {APPOINTMENTS_TITLE}
      </h3>

      {view === "loading" && (
        <div aria-busy="true">
          <div aria-hidden="true" className="h-14 rounded-6 bg-segment-bg" />
          <span className="sr-only">Загрузка…</span>
        </div>
      )}

      {view === "offline" && (
        <p role="status" className="text-body text-muted">
          {APPOINTMENTS_OFFLINE}
        </p>
      )}

      {view === "error" && (
        <div role="alert" className="flex flex-wrap items-center gap-x-10 gap-y-6">
          <p className="text-body text-muted">{APPOINTMENTS_LOAD_FAILED}</p>
          <Button type="button" variant="secondary" size="small" onClick={() => void query.refetch()}>
            <RefreshCw size={icon.button} strokeWidth={icon.stroke} aria-hidden="true" />
            {RETRY_LABEL}
          </Button>
        </div>
      )}

      {view === "ready" && upcoming.length === 0 && (
        <p className="text-body text-muted">
          {query.data?.length === 0 ? APPOINTMENTS_NONE : APPOINTMENTS_NO_UPCOMING}
        </p>
      )}

      {view === "ready" && upcoming.length > 0 && (
        <ul aria-labelledby={headingId}>
          {upcoming.slice(0, SHOWN).map((item) => (
            <li key={item.id} className="text-body font-bold break-words text-ink">
              {appointmentWhen(item.start, today)} · {item.serviceName}
            </li>
          ))}
        </ul>
      )}

      {view === "ready" && upcoming.length > SHOWN && (
        <p className="text-body text-muted">{moreAppointmentsLabel(upcoming.length - SHOWN)}</p>
      )}
    </section>
  );
}
