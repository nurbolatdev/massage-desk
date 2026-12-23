import { clientName } from "@/lib/data/clients";
import {
  type Conversation,
  CONVERSATION_LIST_LABEL,
  type ConversationTag,
  conversationTag,
  conversationTime,
  messagePreview,
  TAG_LABEL,
} from "@/lib/data/conversations";
import { ClientAvatar } from "@/pages/clients/ClientAvatar";

const TAG_STYLES: Record<ConversationTag, string> = {
  help: "bg-accent-soft text-accent-strong",
  master: "bg-ink text-surface",
  bot: "bg-primary-soft text-primary-strong",
};

/** Conversation rows in the order they come from the server. */
export function ConversationList({
  conversations,
  today,
}: {
  conversations: readonly Conversation[];
  today: string | undefined;
}) {
  return (
    <ul aria-label={CONVERSATION_LIST_LABEL}>
      {conversations.map((conversation) => {
        const tag = conversationTag(conversation);
        const preview = messagePreview(conversation);
        const { lastMessage } = conversation;
        return (
          <li key={conversation.id} className="flex gap-10 border-b border-divider px-14 py-12">
            <ClientAvatar
              name={conversation.clientName}
              tone={conversation.waiting ? "attention" : "default"}
            />
            <div className="flex min-w-0 flex-1 flex-col gap-4">
              <div className="flex justify-between gap-6">
                <span className="min-w-0 break-words text-body font-bold text-ink">
                  {clientName({ name: conversation.clientName, phone: conversation.clientPhone })}
                </span>
                {lastMessage && (
                  <span className="shrink-0 whitespace-nowrap text-label font-normal text-muted">
                    {conversationTime(lastMessage.at, today)}
                  </span>
                )}
              </div>
              {preview !== null && (
                <span className="truncate text-secondary font-normal text-muted">{preview}</span>
              )}
              <span
                className={`self-start rounded-6 px-8 py-2 text-label font-extrabold ${TAG_STYLES[tag]}`}
              >
                {TAG_LABEL[tag]}
              </span>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
