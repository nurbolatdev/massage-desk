-- The last decision of staff whether to tell the client about the booking or move; null = never asked.
alter table appointments add column notify_client boolean;
