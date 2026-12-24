import { CircleAlert } from "lucide-react";
import { type RefObject, useCallback, useId, useRef } from "react";

import { icon } from "@/components/icon";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  CALL_BACK_REPLY,
  REPLY_BOT_HINT,
  REPLY_FIELD_LABEL,
  REPLY_MAX_LENGTH,
  REPLY_OFFLINE_TEXT,
  REPLY_PLACEHOLDER,
  REPLY_SENT_TEXT,
  SENDING_LABEL,
  SEND_LABEL,
} from "@/lib/data/reply";

type ReplyPanelProps = {
  text: string;
  onChangeText: (text: string) => void;
  notices: string[];
  /** Why the master cannot write at all; takes the place of the field. */
  closedNotice: string | null;
  online: boolean;
  botAnswers: boolean;
  sending: boolean;
  sent: boolean;
  /** Who answers is being switched. */
  disabled: boolean;
  onSend: () => void;
  fieldRef: RefObject<HTMLTextAreaElement | null>;
};

const DISABLED_CLASS =
  "aria-disabled:bg-disabled-bg aria-disabled:text-neutral-fg aria-disabled:border-disabled-bg";

/**
 * The master's reply to the client. Only the button sends: a message cannot be taken back.
 * `readOnly` and `aria-disabled` keep the focus in place.
 */
export function ReplyPanel({
  text,
  onChangeText,
  notices,
  closedNotice,
  online,
  botAnswers,
  sending,
  sent,
  disabled,
  onSend,
  fieldRef,
}: ReplyPanelProps) {
  const fieldId = useId();
  const hintId = useId();
  // A closed window takes the field away; the focus it held moves to the explanation.
  const focusLost = useRef(false);
  const watchField = useCallback((controls: HTMLDivElement) => {
    // Runs while the controls are still in the document.
    return () => {
      focusLost.current = controls.contains(document.activeElement);
    };
  }, []);
  const takeFocus = useCallback((notice: HTMLParagraphElement | null) => {
    if (notice === null || !focusLost.current) return;
    focusLost.current = false;
    notice.focus();
  }, []);
  const hint = !online
    ? REPLY_OFFLINE_TEXT
    : botAnswers
      ? REPLY_BOT_HINT
      : null;
  const blocked = !online || sending || disabled || botAnswers || text.trim() === "";
  // Only fills the field, so it works offline too; a typed text is never replaced.
  const callBackBlocked = sending || botAnswers || text.trim() !== "";

  return (
    <div className="flex flex-col gap-10 border-t border-line px-14 py-12">
      {notices.map((notice) => (
        <p key={notice} role="alert" className="text-secondary text-danger">
          {notice}
        </p>
      ))}
      {closedNotice !== null && !sending ? (
        <p
          ref={takeFocus}
          tabIndex={-1}
          className="flex items-center gap-8 rounded-10 bg-accent-soft px-12 py-10 text-secondary text-accent-strong">
          <CircleAlert
            size={icon.banner}
            strokeWidth={icon.stroke}
            aria-hidden="true"
            className="shrink-0 text-warning-icon"
          />
          {closedNotice}
        </p>
      ) : (
        <>
          {hint !== null && (
            <p id={hintId} className="text-secondary text-muted">
              {hint}
            </p>
          )}
          <div ref={watchField} className="flex flex-col gap-10">
            <button
              type="button"
              aria-disabled={callBackBlocked}
              aria-describedby={hint === null ? undefined : hintId}
              className={`min-h-target self-start rounded-full border border-on-primary-muted bg-primary-faint px-12 text-secondary text-primary-strong ${DISABLED_CLASS}`}
              onClick={() => {
                if (callBackBlocked) return;
                onChangeText(CALL_BACK_REPLY);
                fieldRef.current?.focus();
              }}
            >
              {CALL_BACK_REPLY}
            </button>
            <div className="flex items-end gap-8">
              <Label htmlFor={fieldId} className="sr-only">
                {REPLY_FIELD_LABEL}
              </Label>
              <textarea
                id={fieldId}
                ref={fieldRef}
                rows={2}
                maxLength={REPLY_MAX_LENGTH}
                readOnly={botAnswers || sending}
                // The bot hint is a line above: a placeholder would be cut off in a narrow panel.
                placeholder={botAnswers ? undefined : REPLY_PLACEHOLDER}
                value={text}
                onChange={(event) => onChangeText(event.target.value)}
                className="min-w-0 flex-1 resize-none rounded-10 border border-border-strong bg-bg px-12 py-10 text-body text-ink read-only:text-muted placeholder:text-muted"
              />
              <Button
                type="button"
                aria-disabled={blocked}
                aria-describedby={hint === null ? undefined : hintId}
                className={DISABLED_CLASS}
                onClick={() => {
                  if (blocked) return;
                  onSend();
                }}
              >
                {sending ? SENDING_LABEL : SEND_LABEL}
              </Button>
            </div>
          </div>
        </>
      )}
      {/* Always mounted, so a screen reader hears the change. */}
      <div role="status" className="sr-only">
        {sending ? SENDING_LABEL : sent ? REPLY_SENT_TEXT : ""}
      </div>
    </div>
  );
}
