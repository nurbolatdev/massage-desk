# Data model

Source of truth: Flyway migrations in [`apps/api/src/main/resources/db`](../apps/api/src/main/resources/db).

- `migration/` — portable PostgreSQL schema (local, tests, Supabase).
- `migration-supabase/` — only with profile `supabase`: link to Supabase Auth, row level security, realtime.
- `seed-dev/` — only with profile `seed`: placeholder working hours (repeatable, idempotent). Never enable on prod.

## Connecting to the Supabase dev project
1. In the project dashboard open **Connect** and copy the **session pooler** connection details (port 5432).
2. Create `apps/api/.env` (git-ignored) from `apps/api/.env.example`:
   `DATABASE_URL=jdbc:postgresql://<pooler-host>:5432/postgres?sslmode=require`, `DATABASE_USER=postgres.<project-ref>`, `DATABASE_PASSWORD`, `SUPABASE_URL=https://<project-ref>.supabase.co` (no trailing slash; used to verify staff tokens, required with profile `supabase`).
3. Run from `apps/api`: `./mvnw spring-boot:run -Dspring-boot.run.profiles=supabase,seed`.
   The `supabase` profile reads `.env` and applies both migration locations; `seed` adds the dev data.
   For prod use `supabase` only (see [deploy.md](deploy.md)).
4. Once per Supabase project, in the SQL editor, close Flyway's own table to the REST API:
   `alter table public.flyway_schema_history enable row level security;` (no policies on purpose).
   It cannot be a migration: Flyway holds a lock on that table while migrating, so the statement times out.

All timestamps are `timestamptz` (UTC); apps display them in `settings.time_zone`.

```mermaid
erDiagram
  clients ||--o{ appointments : books
  services ||--o{ appointments : "booked as"
  clients ||--|| conversations : has
  conversations ||--o{ messages : contains
  conversations ||--o| bot_sessions : tracks
  profiles ||--o{ devices : "push to"
  clients {
    uuid id
    text phone "E.164, unique"
    text name
  }
  services {
    uuid id
    text name
    int duration_min
    numeric price
  }
  appointments {
    uuid id
    tstzrange period
    text status "confirmed, cancelled, no_show, done"
    text source "bot, manual"
    bool notify_client "null = never asked"
  }
  conversations {
    uuid id
    bool human_mode
    bool needs_attention
    timestamptz last_inbound_at
  }
  messages {
    uuid id
    text direction "in, out"
    text author "client, bot, master"
    text wa_message_id
    bigint seq "order of arrival"
  }
  bot_sessions {
    uuid conversation_id
    text step "menu..cancel_confirm"
    uuid service_id
    date day
    timestamptz start_at
    uuid appointment_id
    timestamptz updated_at
  }
```

Also: `working_hours` (ISO weekday 1–7, several blocks per day for breaks), `time_off`, `settings` (single row), `profiles` (roles `master` / `admin`), `devices` (push tokens).
Incoming WhatsApp messages are written by the webhook (`direction = 'in'`, `author = 'client'`): one `conversations` row per client, `messages.wa_message_id` is unique, and `conversations.last_inbound_at` marks the start of the 24-hour reply window (advanced only by newly stored messages).
`messages.seq` (`V9`, identity) is the order in which the server saw the messages; the history, `lastMessage` and `waiting` of a conversation follow it. An incoming message gets its number when it is stored, an outgoing one takes it before the request to WhatsApp, so a client message that arrives during the send counts as newer than the reply. A failed send leaves a gap in the numbers. `created_at` is a different thing: the time shown to staff, taken from WhatsApp for incoming messages and from the API clock for outgoing ones, and used by the statistics. Messages stored before `V9` were numbered by `(created_at, id)`.
`conversations.human_mode` is changed by staff through `PATCH /conversations/{id}`; while it is `true` the bot is silent in that conversation. `conversations.needs_attention` means the conversation needs the master's help: nothing sets it yet (planned with the AI assistant in M3), and handing the conversation back to the bot clears it. A reply of the master (`POST /conversations/{id}/messages`) turns `human_mode` on and clears `needs_attention`.
`bot_sessions` (`V5`) stores one row per conversation (`conversation_id` primary key referencing `conversations(id) on delete cascade`) with the client's current step in the button booking flow (`step` in `menu`, `service`, `day`, `time`, `confirm`, `move_pick`, `cancel_pick`, `cancel_confirm`), optional `service_id`, local `day` (in `settings.time_zone`), `start_at`, `appointment_id`, and `updated_at` written from the API clock (sessions aged 24 hours or older restart from `menu`). There are no foreign keys to `services` or `appointments`: domain services re-check the ids on every use, and foreign keys would block deleting appointments in tests.
`daily_summaries` (`V6`) stores one row per local day (`day` primary key, in `settings.time_zone`) with `sent_at` written from the API clock, inserted once per day by the morning summary and never updated.
`appointments.notify_client` (`V10`, nullable) is the last explicit decision of staff whether to tell the client about a booking or a move; `null` means they were never asked.
`client_notices` (`V11`) marks the staff bookings and moves handled by the notice job: `event_id` (primary key referencing `events(id) on delete cascade`), `claimed_at` written from the API clock, and `outcome` (`sent`, `off`, `skipped`, `window_closed`, `failed`; `null` until handled). It holds no personal data. When several events of one appointment are handled together, only the latest one gets the outcome.
`message_deliveries` (`V12`) stores the delivery status of a message as reported by WhatsApp: `wa_message_id` (primary key), `status` (`sent`, `failed`, `delivered`, `read`; only a stronger one, in this order, replaces the stored one), `error_code` (Meta's error code, only for `failed`) and `updated_at` written from the API clock. There is no foreign key to `messages`: a status can arrive before the sent message is recorded, so it waits here and reads join the two by `wa_message_id`. `wa_message_id` is personal data: WhatsApp encodes the client's phone number in it. Rows are not removed together with `messages`, so erasing a client must also delete their rows here.
`visit_reminders` (`V13`) marks the visit reminders taken by the reminder job: `appointment_id` (references `appointments(id) on delete cascade`), `kind` (`day_before`, `same_day`), `start_at` (the visit time the reminder is about), `claimed_at` written from the API clock, and `outcome` (`sent`, `no_conversation`, `failed`; `null` until handled). The primary key is `(appointment_id, kind, start_at)`: at most one reminder of a kind for a visit time, and an appointment moved to another time is reminded about the new one. It holds no personal data. The column `appointments.reminder_sent_at` is not used: one column cannot hold two kinds and an outcome.
`V8` adds three default services (Классический массаж 60 min, Массаж спины 30 min, Массаж всего тела 90 min, placeholder prices) only when `services` is empty; a database that already has any service, active or hidden, is unchanged.

## Row level security (Supabase)
Only with profile `supabase` (`migration-supabase/`). Every policy is select-only and for the `authenticated` role:
- `staff_read` — `is_staff()`, on all business tables except `devices`, and on the three log tables.
- `own_profile_read` — on `profiles` a staff member sees only their own row.

There are no insert/update/delete policies: an insert through the Supabase REST API fails (SQLState `42501`), an update or delete changes no rows. Every write goes through the API, which connects as the table owner and is not limited by RLS. `idempotency_keys` (`V4_1`), `bot_sessions` (`V5_1`), `devices` (`V5_2`, push tokens), `daily_summaries` (`V6_1`), `client_notices` (`V11_1`), `message_deliveries` (`V12_1`) and `visit_reminders` (`V13_1`) have RLS enabled with no policies: staff cannot read or write them through Supabase, only the API does. `flyway_schema_history` is closed manually (see step 4 above). Without that step a staff token can also update or delete the migration history through the REST API.

The comments in `V1_1` ("API is not limited") and `V3` ("staff may write these tables directly") are outdated: the current rule is read-only RLS from `V3_1`. Applied migrations are not edited because of Flyway checksums. `V3_1` also pins `is_staff()` to `search_path = public, pg_temp`.

Covered by `SupabasePoliciesTests` on a stand-in database (roles, `auth.uid()` and the realtime publication recreated by a script). It does not cover JWT verification and role switching by PostgREST, the exact grants of a real project, Realtime's own checks, or which role the API uses on Supabase dev and prod.

## Schedule constraints
- `clients_phone_e164` — phones are stored in E.164 (`+` and 9 to 15 digits).
- `time_off_period_bounded` — a time off period is a finite half-open range `[start, end)`.
- `working_hours_no_overlap` — working hour blocks of one day neither overlap nor touch.
- `appointments_period_bounded` (`V7`) — an appointment period is a finite half-open range `[start, end)`. The constraint is created `not valid`: existing rows are not re-checked, new and updated rows are.
- Indexes for the statistics queries (`V7`): `appointments_period_start_idx` on `lower(period)` and `appointments_client_start_idx` on `(client_id, lower(period))`.

The API validates first (400/422); the constraints guard direct writes. Covered by `ScheduleConstraintsTests` and, for `appointments_period_bounded`, `AppointmentOverlapConstraintTests`.

## No double booking
```sql
constraint appointments_no_overlap
    exclude using gist (period with &&) where (status = 'confirmed')
```
`[start, end)` ranges allow back-to-back appointments; cancelled ones free the time. Covered by `AppointmentOverlapConstraintTests`. One schedule lock (a transaction-scoped advisory lock) orders booking, rescheduling, adding time off, replacing working hours and changing the time zone, so parallel writes queue up instead of deadlocking and never check each other's uncommitted rows; the constraint still decides overlaps. Settings updates also lock the settings row, after the schedule lock, so a parallel change of the address or the bot switch cannot write an old time zone back.

## Idempotency keys
`idempotency_keys` stores a snapshot of a created appointment (`client_id`, `service_id`, `start_at`, `end_at`, `appointment_id`) keyed by a unique `(user_id, idempotency_key)` constraint. `appointment_id` cascades on delete (`on delete cascade`); there are no foreign keys to `profiles`, `clients` or `services` because rows live at most 24 hours. `created_at` is written from the API clock, and the API deletes expired rows (`created_at < now - 24h`) lazily on the next keyed booking request. The booking bot writes keys with a fixed bot `user_id` (not a staff id).

## Observability (append-only)
- `events` — domain event log: `type` (e.g. `appointment_created`), `entity_type`, `entity_id`, `actor` (client, bot, master, admin, system), `payload` (jsonb object).
  `entity_id` has no foreign key: it may point to any table, and events outlive deleted rows.
- `ai_runs` — one row per AI assistant call: model, prompt version, intent, status, tokens, cost, latency, tool calls, error.
- `webhook_logs` — incoming WhatsApp webhooks: `signature_valid`, `status` (`received`, `processed`, `duplicate`, `rejected`, `failed`), `error`, `payload` (jsonb), `processed_at`. Refused deliveries (`rejected`: `app_secret_not_set`, `missing_signature`, `invalid_signature`, `body_too_large`, `signature_valid = false`) and unparseable signed ones (`failed`: `invalid_json`, `nul_character`, `signature_valid = true`) are stored with `payload = null`. Valid signed deliveries are first saved as `received` with `payload`, then processed and updated with `processed_at` to `processed`, `duplicate` (every message in the delivery was already stored), or `failed` (`error` holds the exception class name and `payload` is kept).

All three are indexed by `created_at`. The API writes them; on Supabase staff can only read them (RLS policy `staff_read`).
Domain events are written by `DomainEventRecorder` inside the caller's transaction (propagation `MANDATORY`).

Appointment events (entity type `appointment`, written by `AppointmentService` in the same transaction as the change; payload: ids and ISO-8601 UTC times only, no names or phones):
- `appointment_created` — `client_id`, `service_id`, `start`, `end`, `source`, optional `notify_client`
- `appointment_rescheduled` — `client_id`, `service_id`, `previous_start`, `previous_end`, `start`, `end`, optional `notify_client`
- `appointment_cancelled`, `appointment_no_show` — `client_id`, `service_id`, `start`, `end`

Client events (entity type `client`, written by `ClientService` in the changing transaction, actor from the token role or `client` on the first incoming WhatsApp message from a new phone):
- `client_created` — payload `{}` (also written by the WhatsApp webhook with actor `client` when a new phone messages for the first time)
- `client_updated` — only when something really changed; payload as below, with the changed fields `name` and/or `notes` named only

Service events (entity type `service`, written by `ServiceCatalog`):
- `service_created` — snapshot: `name`, `duration_min`, `price` (plain decimal string), `sort_order`
- `service_updated`, `service_deactivated` — change payload over `name`, `duration_min`, `price`, `sort_order`, `active`; a change that turns `active` from true to false is `service_deactivated`, any other effective change (reactivation included) is `service_updated`

Conversation events (entity type `conversation`, written by `ConversationService` in the changing transaction, actor from the token role):
- `conversation_mode_changed` — `human_mode` (the new value); written only when the mode really changes

Schedule and settings events (written in the changing transaction, after the change is flushed; a refused change writes none):
- `working_hours_replaced` — entity-less (`entity_id` null); `from`/`to` are the whole old and new week as `[{"weekday": 1, "start": "09:00", "end": "13:00"}, ...]` ordered by weekday and start, `forced` (the `force` flag of the request), `conflict_ids` (confirmed appointments left outside the new week); an identical week writes no event
- `time_off_created` — entity type `time_off`; `start`, `end` (ISO-8601 UTC), `forced`, `conflict_ids` (confirmed appointments inside the period); the free-text reason is not copied
- `time_off_deleted` — entity type `time_off`; `start`, `end`
- `settings_changed` — entity-less; change payload over `time_zone`, `address` (named only, personal) and `bot_enabled`, plus `forced` (the `force` flag of the request) and `conflict_ids` (confirmed appointments that the new zone leaves outside the working hours; empty when the zone did not change or every appointment still fits)

Change payload: `{"changed": [field, ...], "from": {...}, "to": {...}}`, snake_case field names. `from`/`to` hold values only for fields that are not personal data; personal fields (client `name` and `notes`) appear in `changed` only, because events are append-only and outlive the rows, so personal text copied there could never be erased. A change that changes nothing writes no event. Some events are not about a single entity and are stored with `entity_id` null (`DomainEventRecorder.record(type, actor, payload)`).

The actor comes from the token role (`master` or `admin`); the bot uses `bot` for `appointment_created`, `appointment_rescheduled` and `appointment_cancelled`. A refused action writes no event.
