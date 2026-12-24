# API

Spring Boot, `apps/api`. The OpenAPI 3.1 document is served at `GET /v3/api-docs` (staff token required, no Swagger UI). The committed copy is `apps/api/openapi.json`, refreshed by `npm run api:openapi` (needs Docker), and `./mvnw verify` fails when it is out of date.

## Contract

`packages/api-types` exports `paths`, `components` and `operations` generated from `openapi.json`. It also exports `ApiProblem` (the body of every error response) and `ErrorCode`: `import type { ApiProblem, ErrorCode } from "@massage-desk/api-types"`. Clients use `import type` only and never hand-write API types. After changing an endpoint, run `npm run api:types` and commit both files.

## Authentication

Every staff request sends `Authorization: Bearer <Supabase access token>`. The token is verified with the project JWKS (`${SUPABASE_URL}/auth/v1/.well-known/jwks.json`), algorithms ES256 and RS256, issuer `${SUPABASE_URL}/auth/v1`, audience `authenticated`. The Supabase project must use JWT signing keys (dashboard, JWT Keys); the legacy shared secret is not supported, and with it every request gets `401`.

- Open without a token: `/health`, `/health/*`, `/webhook/whatsapp`.
- Staff is a row in `profiles` whose `user_id` equals the token `sub`; its `role` is `master` or `admin`. The role is read from the database on every request, never from token claims.
- `/admin/*` is admin only. Everything else needs `master` or `admin`; admin can do everything master can.
- `401`: token missing, invalid, expired, or issued for another audience or issuer.
- `403`: valid token, but the user is not staff or the role is not enough.

Browser access (CORS): only the origin set in `ADMIN_ORIGIN` (default `http://localhost:5173`, the admin dev server) may call the API. It is one origin in the form `https://host[:port]`; a wildcard `*`, an empty value, a path or a trailing slash make the API fail at startup. Allowed methods are GET, POST, PUT, PATCH and DELETE, allowed headers are `Authorization`, `Content-Type` and `Idempotency-Key`, and credentials are not allowed. Preflight requests need no token, and `401`/`403` answers carry the same origin header, so the browser can show them.

Errors from the endpoints below use RFC 9457 problem details (`application/problem+json`).

### Errors

Every documented error response is an `ApiProblem` (`application/problem+json`):

| Member | Type | Required | Meaning |
|---|---|---|---|
| `type` | string | no | absent while it is `about:blank` |
| `title` | string | yes | the HTTP reason phrase |
| `status` | number | yes | the HTTP status |
| `detail` | string | yes | human-readable text; may change, never branch on it |
| `instance` | string | yes | the request path |
| `code` | `ErrorCode` | yes | machine-readable reason; branch on this |
| `conflicts` | array | no | only with `APPOINTMENT_CONFLICT`: the confirmed appointments in the way, ordered by start |

Client errors raised by the framework (malformed body, wrong type, missing field or parameter, unknown path, wrong method or media type) carry the code `INVALID_REQUEST` and the framework's `detail`.

`401` and `403` come from the security layer with an empty body and no `code`; handle them by status. `5xx` are not part of the contract: show a generic error and retry later. The exception is `POST /conversations/{id}/messages`: never retry it automatically after any `5xx`. Its `502` with `MESSAGE_NOT_SENT` is part of the contract (see [Messages](#messages)).

| `code` | Status | `detail` |
|---|---|---|
| `INVALID_REQUEST` | 400, 404, 405, 406, 415 | the framework's text |
| `CLIENT_NOT_FOUND` | 404 | `client not found` |
| `CONVERSATION_NOT_FOUND` | 404 | `conversation not found` |
| `SERVICE_NOT_FOUND` | 404 | `service not found` |
| `APPOINTMENT_NOT_FOUND` | 404 | `appointment not found` |
| `TIME_OFF_NOT_FOUND` | 404 | `time off not found` |
| `INVALID_PHONE` | 400 | `invalid phone number` |
| `UNKNOWN_TIME_ZONE` | 400 | `unknown time zone` |
| `OUTSIDE_SCHEDULE` | 422 | `time is outside working hours, in time off or in the past` |
| `INVALID_HOURS` | 422 | `block must start before it ends`, `blocks of one day must not overlap or touch` |
| `INVALID_TIME_OFF` | 422 | `time off must start before it ends`, or the period is out of range |
| `IDEMPOTENCY_KEY_REUSED` | 422 | `idempotency key was already used with another request` |
| `TIME_TAKEN` | 409 | `time is already booked` |
| `NOT_CONFIRMED` | 409 | `appointment is <status>` |
| `NOT_STARTED` | 409 | `appointment has not started yet` |
| `PHONE_TAKEN` | 409 | `client with this phone already exists` |
| `APPOINTMENT_CONFLICT` | 409 | `time off overlaps confirmed appointments`, `confirmed appointments are outside the new working hours` or `confirmed appointments are outside the working hours in the new time zone`, with `conflicts` |
| `REPLY_WINDOW_CLOSED` | 409 | `the 24-hour reply window is closed` |
| `MESSAGE_NOT_SENT` | 502 | `WhatsApp did not accept the message` |

The `422` title is `Unprocessable Content` (RFC 9110 name); the status code is `422`.

To add a staff member, create the user in Supabase Auth, then run:

```sql
insert into profiles (user_id, role, display_name) values ('<auth user id>', 'master', '<name>');
```

| Method | Path | Status | Purpose |
|---|---|---|---|
| GET | `/health` | ✅ M0 | Liveness and readiness |
| GET | `/webhook/whatsapp` | ✅ M0 | Meta webhook verification |
| POST | `/webhook/whatsapp` | ✅ M2 | Incoming deliveries: signature checked, delivery logged, client messages stored once per message id |
| GET | `/slots?serviceId&day[&excludeAppointmentId]` | ✅ M1 | Free start times for a service on a day |
| GET | `/appointments?from&to` | ✅ M1 | Appointments touching the local days |
| GET | `/appointments/{id}` | ✅ M1 | One appointment with names, any status |
| POST | `/appointments` | ✅ M1 | Create; `409` when the time is taken; optional `Idempotency-Key` |
| POST | `/appointments/{id}/reschedule` | ✅ M1 | Move, keeping the booked length |
| POST | `/appointments/{id}/cancel` | ✅ M1 | Cancel; frees the time |
| POST | `/appointments/{id}/no-show` | ✅ M1 | Mark a no-show after the start |
| GET | `/clients?q&segment&limit&offset` | ✅ M1 | List and search clients with visit stats |
| GET | `/clients/summary` | ✅ M1 | Number of clients and new ones in the last 30 days |
| POST | `/clients` | ✅ M1 | Add a client; `409` when the phone exists |
| GET | `/clients/{id}` | ✅ M1 | One client |
| GET | `/clients/{id}/stats` | ✅ M1 | Visit stats of one client |
| GET | `/clients/{id}/appointments?limit&offset` | ✅ M1 | A client's appointments, newest first |
| PATCH | `/clients/{id}` | ✅ M1 | Change name or notes |
| GET | `/services` | ✅ M1 | All services, active and inactive |
| POST | `/services` | ✅ M1 | Add a service |
| PATCH | `/services/{id}` | ✅ M1 | Change or deactivate a service |
| GET | `/working-hours` | ✅ M1 | The weekly working hours |
| PUT | `/working-hours` | ✅ M1 | Replace the whole week |
| GET | `/time-off?from&to` | ✅ M1 | Time off touching the local days |
| POST | `/time-off` | ✅ M1 | Add a day off or vacation |
| DELETE | `/time-off/{id}` | ✅ M1 | Remove time off |
| GET | `/settings` | ✅ M1 | Time zone, address, bot switch |
| PATCH | `/settings` | ✅ M1 | Change settings |
| GET | `/conversations?waiting&humanMode&limit&offset` | ✅ M2 | List conversations, the waiting ones first |
| GET | `/conversations/summary` | ✅ M2 | Number of conversations waiting for the master |
| GET | `/conversations/{id}` | ✅ M2 | One conversation |
| PATCH | `/conversations/{id}` | ✅ M2 | Choose who answers: the master or the bot |
| GET | `/conversations/{id}/messages?before&limit` | ✅ M2 | Message history, newest first |
| POST | `/conversations/{id}/messages` | ✅ M2 | Reply as the master; the bot stops answering |
| POST | `/devices` | ✅ M4 | Register this phone's push token; repeating is safe |
| DELETE | `/devices/{id}` | ✅ M4 | Stop notifications on this phone |
| GET | `/stats/overview?period&date` | ✅ M4 | Bookings, revenue, bot share, no-shows and repeat clients for a week, month or quarter (master and admin) |
| GET | `/stats/activity?period&date` | ✅ M4 | Busy hours, first response time and the conversation funnel for a week, month or quarter (master and admin) |
| GET | `/admin/webhook-deliveries?status&before&limit` | ✅ M2 | Webhook delivery log (admin only) |
| GET | `/admin/*` | M1–M5 | Diagnostics (admin only) |

## Free time

`GET /slots?serviceId=<uuid>&day=YYYY-MM-DD` returns the free start times of a service on one day (an inactive service only when rescheduling its confirmed appointment, see `excludeAppointmentId`). `day` is a local date in the master's time zone.

```json
{"day":"2026-11-03","timeZone":"Asia/Tashkent","durationMin":60,"starts":["2026-11-03T10:00:00+05:00","2026-11-03T10:30:00+05:00"]}
```

Working hours (with breaks), time off and confirmed appointments are taken into account; times in the past are never offered. A day without working hours gives an empty `starts`.

Optional `excludeAppointmentId=<uuid>` is used when rescheduling: a confirmed appointment with this id does not hold time, and `durationMin` and `starts` are computed for its booked length rather than the current service length (even if the appointment belongs to a different service); an inactive service is also accepted when `excludeAppointmentId` points to a confirmed appointment of that service. If the id is unknown or the appointment is not `confirmed`, the parameter is ignored and the response is the same as without it.

- `400` (`application/problem+json`): `serviceId` or `day` is missing or invalid, or `excludeAppointmentId` is invalid.
- `404` (`application/problem+json`): the service does not exist, or is inactive (unless `excludeAppointmentId` is a confirmed appointment of that service).

Configuration: `APP_SLOTS_STEP` (grid of offered start times, default `30m`) and `APP_SLOTS_MIN_NOTICE` (how far ahead the first start is, default `0m`).

## Appointments

`POST /appointments` books a service for an existing client. The end is the start plus the service length; the client never sends it.

```json
{"clientId":"<uuid>","serviceId":"<uuid>","start":"2026-11-03T10:00:00+05:00"}
```

Response `201`:

```json
{"id":"<uuid>","clientId":"<uuid>","serviceId":"<uuid>","start":"2026-11-03T10:00:00+05:00","end":"2026-11-03T11:00:00+05:00","status":"confirmed","source":"manual"}
```

`start` must carry a UTC offset. Any minute is accepted, not only the grid of `/slots`. The time must lie inside one working block (breaks are excluded), outside time off and not in the past. Overlaps with other confirmed appointments are refused by the database, also under concurrent requests.

- `400` (`application/problem+json`): a field is missing or invalid, `start` has no offset, or `Idempotency-Key` is not a UUID.
- `404` (`application/problem+json`): the client does not exist, or the service does not exist or is inactive.
- `409` (`application/problem+json`): the time is already booked.
- `422` (`application/problem+json`): the time is outside working hours, in time off or in the past, or the `Idempotency-Key` was already used with another request.

### Notifying the client

`POST /appointments` and `POST /appointments/{id}/reschedule` accept an optional boolean `notifyClient`.

- `true`: the client is told about this change in WhatsApp when possible (see [whatsapp.md](whatsapp.md#notices-about-staff-bookings)).
- `false`: nothing is sent.
- Missing or `null`: staff were not asked, so nothing is sent. A reschedule without the field also keeps the decision stored on the appointment.
- Any other type, such as `1` or `"true"`, gives `400` (`INVALID_REQUEST`).

The message goes out a minute or two after saving, and the response does not say whether it was delivered. A sent notice is the newest message of the conversation, so it can end its [waiting](#conversations) state.

### Idempotency-Key

`POST /appointments` accepts an optional `Idempotency-Key` header (a UUID generated once per booking form) so a retry after a lost response does not book a second time or fail with a false `409`. Keys are scoped per staff member (token `sub`), and requests are compared by `clientId`, `serviceId` and the `start` instant (regardless of UTC offset). `notifyClient` is not compared: a repeat with another value returns the first response, keeps the first decision and does not give `422`.

- Same key and body within 24 hours: returns `201` with the response as originally created (even if the appointment was later cancelled or rescheduled; read the list for current state). Concurrent retries with the same key serialize under the schedule lock and create one appointment.
- Same key and different body: `422` (`IDEMPOTENCY_KEY_REUSED`).
- Only successful creations store a key; after a `4xx` error a retry runs from scratch. A non-UUID header returns `400` (`INVALID_REQUEST`).

### List

`GET /appointments?from=2026-11-03&to=2026-11-03` returns the appointments that touch the local days `from..to` (both inclusive, in the master's time zone), as an array:

```json
[{"id":"<uuid>","clientId":"<uuid>","clientName":"Aigul","clientPhone":"+998900000801","serviceId":"<uuid>","serviceName":"Classic","start":"2026-11-03T10:00:00+05:00","end":"2026-11-03T11:00:00+05:00","status":"confirmed","source":"bot"}]
```

All statuses are returned (`confirmed`, `cancelled`, `no_show`, `done`), ordered by start. An appointment that crosses midnight is listed for both days. `clientName` may be `null`. The range is at most 62 days.

- `400` (`application/problem+json`, `INVALID_REQUEST`): a date is missing or invalid; `dates must be within 2000-01-01..2100-12-31`; `from must not be after to`; `range must be at most 62 days`.

### One appointment

`GET /appointments/{id}` returns one appointment of any status in the same shape as a list item (`clientName` may be `null`, times carry the master's offset). It serves links without a day, for example from notifications.

- `400` (`application/problem+json`, `INVALID_REQUEST`): the id is not a UUID.
- `404` (`application/problem+json`, `APPOINTMENT_NOT_FOUND`): `appointment not found`.

### Reschedule, cancel and no-show

- `POST /appointments/{id}/reschedule` with `{"start":"2026-11-03T13:00:00+05:00"}` moves the appointment. The booked length is kept (not the current service length) and the same time rules as for creation apply. To offer free times for rescheduling, call `/slots` with `excludeAppointmentId=<id>`. Errors: `400`, `404`, `409` (time taken), `422`.
- `POST /appointments/{id}/cancel` (no body) cancels it and frees the time. Errors: `400`, `404`, `409`.
- `POST /appointments/{id}/no-show` (no body) marks that the client did not come; allowed only once the visit has started, otherwise `409`. Errors: `400`, `404`, `409`.

All three return the updated appointment (same shape as the create response). Any action on an appointment that is not `confirmed` gives `409` with `appointment is <status>`; repeated actions are not idempotent. Errors are `application/problem+json`.

## Clients

`GET /clients` returns a JSON array of clients. `q` (at most 100 characters) filters by name (case-insensitive substring) and, when it consists only of phone characters (digits, `+`, spaces, brackets, dashes), also by phone digits. A blank `q` lists everyone. Order: by name alphabetically, clients without a name last, then by phone. Paging: `limit` 1..200 (default 50), `offset` from 0 (default 0); there is no total count in the list; see `GET /clients/summary`. `segment` (optional: `regular`, `lapsed` or `no_shows`) keeps only clients of that segment; an empty value lists everyone; any other value gives `400`.

```json
{"id":"<uuid>","phone":"+998901234567","name":"Aziza","notes":null,"createdAt":"2026-11-02T10:15:00+05:00","stats":{"visits":3,"totalSpent":280000,"noShows":1,"lastVisitAt":"2026-10-12T10:00:00+05:00","nextAppointmentAt":"2026-11-03T10:00:00+05:00","visitIntervalDays":14}}
```

`POST`, `PATCH` and `GET /clients/{id}` return the same client without `stats`.

**Visit stats.** A visit is an appointment that is `done`, or `confirmed` and already ended; an appointment in progress is not counted. `GET /clients/{id}/stats` returns the same `stats` object for one client:

- `visits`: the number of visits.
- `totalSpent`: the sum of the current service prices over the visits (`0` without visits).
- `noShows`: appointments marked `no_show`.
- `lastVisitAt`: the start of the last visit, or `null`.
- `nextAppointmentAt`: the start of the earliest `confirmed` appointment that starts no earlier than now, or `null`.
- `visitIntervalDays`: how often the client comes, in days: the time between the first and the last visit divided by `visits - 1`, rounded, at least `1`; `null` with fewer than two visits.

**Segments.** `regular`: 3 or more visits, and the last visit is at most 60 days ago or the client has a next appointment. `lapsed`: at least one visit, no next appointment, and the last visit is more than 60 days ago. `no_shows`: at least one no-show. `regular` and `lapsed` never overlap; `no_shows` can overlap with either.

**Summary.** `GET /clients/summary` returns the counts of all clients, regardless of search and segment; "new" means added within the last 30 days (a rolling window, not a calendar month).

```json
{"total":142,"newLast30Days":9}
```

**History.** `GET /clients/{id}/appointments?limit&offset` returns the client's appointments of all statuses, newest first, in the same shape as `GET /appointments`. Paging is the same as in the list (`limit` 1..200, default 50; `offset` from 0), without a total count. `404` `client not found` for an unknown client.

`POST /clients` takes `{"phone":"+998 90 123-45-67","name":"Aziza","notes":"..."}`; only `phone` is required. The phone is parsed with phone number rules (same as the apps): a number without `+` is read as a number of the default country (`app.phone.default-region`, `UZ`), only valid numbers are accepted, and the result is stored as E.164 (9 to 15 digits) and cannot be changed later, because chats are matched by it. Response `201`.

`PATCH /clients/{id}` takes `name` and/or `notes`. A missing or `null` field is left unchanged; a blank text clears the field. Text is trimmed.

- `400` (`application/problem+json`): invalid field, query parameter or id; `invalid phone number`.
- `404` (`application/problem+json`): `client not found`.
- `409` (`application/problem+json`): `client with this phone already exists`.

Clients cannot be deleted: appointments and chats refer to them.

Known gaps:

- `totalSpent` uses the current service prices: an appointment does not store its price, so changing a price changes the sum of past visits.
- There is no index on `appointments (client_id, …)`; add one when appointments become numerous.
- The segment thresholds (3 visits, 60 days) are fixed in the code.

## Conversations

A conversation is the WhatsApp chat with one client. `GET /conversations` returns a JSON array of conversations; `GET /conversations/{id}` and `PATCH /conversations/{id}` return one in the same shape.

```json
{"id":"<uuid>","clientId":"<uuid>","clientName":"Aziza","clientPhone":"+998901234567","humanMode":false,"waiting":false,"windowClosesAt":"2026-11-04T10:15:00+05:00","lastMessage":{"author":"client","preview":"Hello","at":"2026-11-03T10:15:00+05:00"}}
```

- `clientName` is `null` when the client has no name.
- `humanMode`: `true` when the master answers and the bot stays silent.
- `windowClosesAt`: the client's last message plus 24 hours, in the master's offset; free-text replies are possible before this moment. It is `null` when the client has not written.
- `lastMessage`: the newest message in the order the server saw the messages, which is not necessarily the one with the latest `at`. `author` is `client`, `bot` or `master`; `at` carries the master's offset. The member is absent when the conversation has no messages.
- `preview`: the first 200 characters of the message; `null` for media and templates.

**Waiting.** `waiting` is `true` in two cases:

1. The conversation is marked as needing help.
2. The newest message is from the client, and either `humanMode` is `true` or the bot is switched off in the settings.

While the bot is on and answers the conversation, a new client message does not make it wait.

**List.** Waiting conversations come first, then by the latest message time, conversations without messages last, then by id. Paging: `limit` 1..200 (default 50), `offset` from 0 (default 0); there is no total count.

Two optional boolean filters narrow the list and keep its order; `limit` and `offset` apply to the filtered list. `waiting=true` returns only the conversations that wait for the master, `waiting=false` only the others. `humanMode=true` returns only the conversations the master answers, including the waiting ones; `humanMode=false` only those the bot answers. With both, a conversation must match both. A value that is not a boolean gives `400` (`INVALID_REQUEST`).

**Summary.** `GET /conversations/summary` returns the number of waiting conversations among all of them, regardless of paging.

```json
{"waiting":2}
```

**Who answers.** `PATCH /conversations/{id}` takes `{"humanMode":true}` (the master answers, the bot stays silent) or `{"humanMode":false}` (the bot answers). The field is required. Repeating the current value succeeds and writes no event. `false` also clears the request for help, even when the mode does not change; `true` keeps it.

- `400` (`application/problem+json`, `INVALID_REQUEST`): `limit` or `offset` is out of range, the id is not a UUID, the body is not valid JSON, or `humanMode` is missing or `null`.
- `404` (`application/problem+json`, `CONVERSATION_NOT_FOUND`): `conversation not found`.

Known limits:

- A bot reply that was already being prepared when the mode changed can still be sent.
- After the conversation is handed back to the bot, the booking flow continues from its saved step if that step is less than 24 hours old.
- A conversation that waits because the client had the last word (for example a "thank you") keeps waiting until the master replies, or hands it back to the bot while the bot is on.
- A client message stored just before a reply is sent counts as seen: the reply is the newer message, even if the master had not read the client's one.
- The mode changes only after WhatsApp accepted the reply, so the bot can still answer a client who writes while the master's first reply is being sent.

### Messages

`GET /conversations/{id}/messages?before&limit` returns a JSON array of the messages of one conversation, the newest first.

```json
[{"id":"<uuid>","author":"master","text":"See you at 11","at":"2026-11-03T10:20:00+05:00","deliveryFailed":false},{"id":"<uuid>","author":"client","text":null,"at":"2026-11-03T10:15:00+05:00","deliveryFailed":false}]
```

- `author` is `client`, `bot` or `master`.
- `text` is the whole text; it is `null` (with the key present) for media and templates.
- `at` carries the master's offset.
- `deliveryFailed` is `true` when WhatsApp [reported](whatsapp.md#webhook) that a message sent to the client (`bot` or `master`) was not delivered. It is always present, although the OpenAPI schema does not require it.

**Delivery.** `deliveryFailed: false` does not mean that the message was delivered: it is also the value of client messages and of messages without a report. The report arrives after the message was sent, and a later report that the client got the message turns the value back to `false`, so read the history again to see the current state. A reply that was not delivered still counts as an answer for [`waiting`](#conversations).

**Paging.** `limit` 1..200 (default 50). For older messages pass `before=<id>`, the `id` of the oldest message already loaded. Messages that arrive between two requests do not repeat or skip older ones. A `before` that is unknown or belongs to another conversation gives `200` with an empty array, as does a conversation without messages.

**Order.** Messages are listed in the order the server saw them: a client message when it was received, a reply when its sending started. `at` can therefore be out of order: a client message carries the time it was sent, so one delivered late stands above the master's reply although its `at` is earlier. The first item is the `lastMessage` of the conversation.

**Reply.** `POST /conversations/{id}/messages` sends a text to the client as the master and answers `201` with the new message, in the same shape as a list item.

```json
{"text":"See you at 11"}
```

- `text` is required: at most 4096 characters, not blank, without the NUL character. Surrounding whitespace is removed.
- `author` is `master`, also when an admin sends the reply.
- After WhatsApp accepted the message, `humanMode` becomes `true` and the request for help is cleared. Read the conversation again to get its new state.
- A refused reply (`4xx` or `502`) changes nothing: no message is stored and the mode stays.
- Free text can be sent only within 24 hours of the client's last message (`windowClosesAt`).

**Retries.** There is no `Idempotency-Key`: every accepted request sends a new message, so never repeat one automatically.

- No response from the API (timeout, lost connection): the message may have been sent. Read the history before sending it again.
- `502`: the message is not in the history. If WhatsApp did not answer in time or its answer could not be read, the client may still have received it, so sending again can deliver it twice.
- Any other `5xx`: the message may have been sent and the mode may not have changed. Read the history and the conversation before doing anything else. A message missing from the history does not prove that the client did not get it.

Errors (`application/problem+json`):

- `400` (`INVALID_REQUEST`): `limit` is out of range, `id` or `before` is not a UUID, the body is not valid JSON, or `text` is missing or invalid.
- `404` (`CONVERSATION_NOT_FOUND`): `conversation not found`.
- `409` (`REPLY_WINDOW_CLOSED`): the client has not written in the last 24 hours, or has never written.
- `502` (`MESSAGE_NOT_SENT`): `WhatsApp did not accept the message`; the reason is in the server log.

## Webhook deliveries

`GET /admin/webhook-deliveries?status&before&limit` returns a JSON array of the logged deliveries to the [WhatsApp webhook](whatsapp.md#webhook), the newest first. Admin only.

```json
[{"id":"<uuid>","kind":"message","detail":"text","signatureValid":true,"status":"processed","error":null,"receivedAt":"2026-11-03T10:15:00+05:00","durationMs":412},{"id":"<uuid>","kind":"unknown","detail":null,"signatureValid":false,"status":"rejected","error":"invalid_signature","receivedAt":"2026-11-03T10:14:00+05:00","durationMs":null}]
```

- `kind`: `message` when the delivery carries a message with a type, otherwise `status` when it carries a delivery status, otherwise `other`; `unknown` when no content was logged (a refused delivery or a body that could not be stored).
- `detail`: the type of the first message (`text`, `interactive`, ...) or the first delivery status (`delivered`, ...). It is `null` for `other` and `unknown`, and when the value does not match `[a-z_]{1,32}`.
- `signatureValid`: whether the signature of the request was verified.
- `status`: `received`, `processed`, `duplicate`, `rejected` or `failed`.
- `error`: an error code from the table below, the exception class name when processing failed, or `null` when there was no error.
- `receivedAt` carries the master's offset.
- `durationMs`: approximate processing time in milliseconds (the start comes from the database clock, the end from the API clock), without the bot's reply. It is `null` when the delivery was not processed: refused, not stored as JSON, or still `received`.

`detail`, `error` and `durationMs` keep their keys when `null`. The content of a delivery is never returned.

| `error` | `status` | Meaning |
|---|---|---|
| `app_secret_not_set` | `rejected` | `WHATSAPP_APP_SECRET` is empty, so no signature can be verified |
| `missing_signature` | `rejected` | the `X-Hub-Signature-256` header is absent or blank |
| `invalid_signature` | `rejected` | the header is malformed or does not match the body |
| `body_too_large` | `rejected` | the body exceeds the 3 MiB limit |
| `invalid_json` | `failed` | the signed body is not a JSON object |
| `nul_character` | `failed` | the signed JSON contains `\u0000`, which the database cannot store |

**Paging.** `limit` 1..200 (default 50); there is no total count. For older deliveries pass `before=<id>`, the `id` of the oldest delivery already loaded. Deliveries that arrive between two requests do not repeat or skip older ones. An unknown `before` gives `200` with an empty array. The optional `status` keeps only deliveries with that status.

- `400` (`application/problem+json`, `INVALID_REQUEST`): `status` is not one of the five values (an empty value included), `before` is not a UUID, or `limit` is out of range.

## Services

`GET /services` returns every service, active and inactive, ordered by `sortOrder` then name. The booking screen filters by `active`.

```json
{"id":"<uuid>","name":"Classic","durationMin":60,"price":150000.5,"sortOrder":0,"active":true}
```

`POST /services` takes `name` (up to 100 characters), `durationMin` (5..480), `price` (not negative, up to 2 decimals) and optional `sortOrder` (0..10000; omitted means after the last one). Response `201`.

`PATCH /services/{id}` takes any of `name`, `durationMin`, `price`, `sortOrder`, `active`. A missing or `null` field is left unchanged. Inactive services can be edited and re-enabled.

There is no delete: appointments refer to services, so a service is deactivated with `active: false`. A deactivated service gives `404` on `/slots` (except with `excludeAppointmentId` of a confirmed appointment of that service, so it can still be rescheduled) and cannot be booked; appointments already made keep their service and their booked length, also after a duration change.

- `400` (`application/problem+json`): invalid field or id.
- `404` (`application/problem+json`): `service not found`.

## Working hours

`GET /working-hours` returns the week; `PUT /working-hours` replaces the whole week in one request and returns the stored blocks. Both use the same shape, ordered by weekday, then start.

```json
{"blocks":[{"weekday":1,"start":"09:00","end":"13:00"},{"weekday":1,"start":"14:00","end":"19:00"}]}
```

- `weekday` is the ISO number: 1 = Monday ... 7 = Sunday.
- `start` and `end` are local times `HH:mm` in the master's time zone (`00:00`..`23:59`; no seconds, no `24:00`).
- A weekday without blocks is a day off every week. `{"blocks":[]}` makes every day a day off.
- A break is a gap between two blocks of one day. Blocks of one day must neither overlap nor touch (`09:00-13:00` and `13:00-17:00` must be sent as one block `09:00-17:00`).
- The week is replaced atomically: either all blocks are stored or none. At most 50 blocks.
- The new hours apply to `/slots` and to new appointments at once. Appointments already made are never changed or cancelled.
- Optional `force` (boolean, default `false`). If confirmed appointments that start from now on do not fit inside one block of the new week, the request answers `409` with `conflicts` (`appointmentId`, `clientName` or `null`, `start`, `end` in the master's offset, ordered by start), and the old week stays. With `"force": true` the week is stored anyway. Appointments that have already started are not checked.

```json
{"blocks":[{"weekday":2,"start":"10:00","end":"13:00"}],"force":true}
```

- `400` (`application/problem+json`): missing or invalid field.
- `409` (`application/problem+json`): `confirmed appointments are outside the new working hours`, with `conflicts`.
- `422` (`application/problem+json`): `block must start before it ends`; `blocks of one day must not overlap or touch`.

## Time off

`POST /time-off` takes `start` and `end` (ISO-8601 with an offset), an optional `reason` (up to 200 characters) and an optional `force` (boolean, default `false`). The period is half-open, `[start, end)`. A day off is local midnight to the next local midnight with the master's offset. Response `201`; times are answered in the master's offset.

```json
{"id":"<uuid>","start":"2026-11-03T00:00:00+05:00","end":"2026-11-04T00:00:00+05:00","reason":null}
```

`GET /time-off?from=2026-11-03&to=2026-11-05` lists time off that touches the local days `from..to`, both inclusive, ordered by start (a vacation that began earlier is included). Both dates are required, must lie between 2000-01-01 and 2100-12-31, and cover at most 366 days.

`DELETE /time-off/{id}` answers `204`. There is no edit: delete and create again.

- Periods may overlap each other.
- Time off over confirmed appointments answers `409` with the list of those appointments, unless `force` is `true`. An appointment that ends exactly when the time off starts is not a conflict. With `force: true` the time off is stored and the appointments are never changed or cancelled; the app shows the list so the master can move or cancel them.
- Time off hides the time from `/slots` and refuses new appointments there at once.

- `400` (`application/problem+json`): missing or invalid field, id or date; `from must not be after to`; `range must be at most 366 days`; `dates must be within 2000-01-01..2100-12-31`.
- `404` (`application/problem+json`): `time off not found`.
- `409` (`application/problem+json`): `time off overlaps confirmed appointments`. Besides the usual members the body has `conflicts`, ordered by start:

```json
{"title":"Conflict","status":409,"detail":"time off overlaps confirmed appointments","instance":"/time-off","code":"APPOINTMENT_CONFLICT","conflicts":[{"appointmentId":"<uuid>","clientName":"Aigul","start":"2026-11-03T10:00:00+05:00","end":"2026-11-03T11:00:00+05:00"}]}
```

  `clientName` is `null` when the client has no name.
- `422` (`application/problem+json`): `time off must start before it ends`; `time off must end in the future, start within two years and last at most 366 days`.

## Settings

`GET /settings` returns the business settings; `PATCH /settings` changes them. A field that is absent or `null` stays unchanged; a blank `address` clears it.

```json
{"timeZone":"Asia/Tashkent","address":null,"botEnabled":true}
```

- `timeZone` must be a region id such as `Asia/Tashkent`. Fixed offsets (`+05:00`, `UTC`, `Etc/GMT+5`) are refused because they ignore daylight saving.
- Changing the zone keeps working hours as local times (the same 10:00 in the new zone) and does not move booked appointments, which keep their instants.
- `botEnabled` is stored now; the bot uses it from M2.
- A zone change that differs from the stored zone checks every confirmed appointment that starts from now on against the stored week in the new zone. If one does not fit inside a block, the whole request is refused with `409` and `conflicts`, and nothing of it is stored (not even `address` or `botEnabled`). The times in `conflicts` use the offset of the new zone. The same zone is not checked.
- `force: true` (optional) stores the zone anyway. Appointments are never cancelled, moved or messaged.

- `400` (`application/problem+json`): invalid field or malformed JSON; `unknown time zone`.
- `409` (`application/problem+json`): `confirmed appointments are outside the working hours in the new time zone`, with `conflicts`; send `force: true` to store the zone anyway.

## Devices

`POST /devices` registers a phone's Expo push token for the signed-in staff member (`master` or `admin`).

```json
{"expoPushToken":"ExponentPushToken[xxxxxxxxxxxxxxxxxxxxxx]"}
```

Response `200`:

```json
{"id":"<uuid>"}
```

- Repeating the request with the same token is safe: it returns `200` with the same `id` and moves the token to the staff member who sent it last.
- `DELETE /devices/{id}` removes the device if it belongs to the caller and answers `204`; an unknown `id` or another staff member's device is ignored and also answers `204`.
- The server sends notifications to every registered device through the Expo push service; a token the service reports as no longer registered is removed, and the app registers again at its next start.
- Registered devices get a notification when a client books, cancels or moves an appointment in WhatsApp, after the change is saved; changes made by staff in the app or the admin panel do not notify. The notification `data` has `type` (`appointment_created`, `appointment_cancelled`, `appointment_rescheduled`) and `appointmentId`; Android channel `appointments`. Sending is best effort and never delays or fails the booking.
- Every morning at `app.summary.time` (default `08:00`, master's time zone) registered devices get one summary: title «Сегодня N клиентов», text «Первый в HH:mm — client, service»; N is the number of distinct clients among confirmed appointments that start that local day (not the number of appointments); no notification on a day without them; `data` `{"type":"daily_summary"}` (opens «Сегодня»), channel `appointments`; sent at most once a day (the day is recorded in `daily_summaries`), with a 2-hour catch-up after restarts; best effort.

- `400` (`application/problem+json`): `expoPushToken` is missing, blank, not an Expo push token (`ExpoPushToken[...]` or `ExponentPushToken[...]`) or longer than 255 characters; malformed JSON; or `id` on `DELETE` is not a UUID.

## Statistics

`GET /stats/overview?period=week&date=2019-03-13` returns booking, revenue, service and repeat-client numbers for a calendar period in the master's time zone, together with totals for the previous period. Both `master` and `admin` may call it.

```json
{
  "period": "week",
  "from": "2019-03-11",
  "to": "2019-03-17",
  "previousFrom": "2019-03-04",
  "previousTo": "2019-03-10",
  "timeZone": "Asia/Tashkent",
  "current": {
    "appointments": 4,
    "botAppointments": 3,
    "manualAppointments": 1,
    "botPercent": 75,
    "noShows": 1,
    "noShowPercent": 25,
    "visits": 3,
    "revenue": 32000.00
  },
  "previous": {
    "appointments": 2,
    "botAppointments": 1,
    "manualAppointments": 1,
    "botPercent": 50,
    "noShows": 0,
    "noShowPercent": 0,
    "visits": 2,
    "revenue": 16000.00
  },
  "days": [
    {"day": "2019-03-11", "bot": 1, "manual": 0},
    {"day": "2019-03-12", "bot": 0, "manual": 1},
    {"day": "2019-03-13", "bot": 1, "manual": 0},
    {"day": "2019-03-14", "bot": 0, "manual": 0},
    {"day": "2019-03-15", "bot": 0, "manual": 0},
    {"day": "2019-03-16", "bot": 0, "manual": 0},
    {"day": "2019-03-17", "bot": 1, "manual": 0}
  ],
  "services": [
    {"serviceId": "<uuid>", "name": "Stats Full", "durationMin": 90, "appointments": 3, "revenue": 24000.00},
    {"serviceId": "<uuid>", "name": "Stats Back", "durationMin": 60, "appointments": 1, "revenue": 8000.00}
  ],
  "repeatClients": {"clients": 3, "repeatClients": 2, "percent": 67}
}
```

**Period rules:**

- `period`: `week` (ISO Monday–Sunday), `month` (calendar month) or `quarter` (calendar quarter: Jan–Mar, Apr–Jun, Jul–Sep, Oct–Dec); default `week`.
- `date` (`YYYY-MM-DD`, optional): any local day inside the period; defaults to today in the master's time zone. Must lie within `2000-01-01..2100-12-31`.
- `from..to` and `previousFrom..previousTo` (both inclusive) are local days in `timeZone` (`[from 00:00, to+1 00:00)` in the master's time zone). `previous` is the calendar week, month or quarter before `current` (the calendar period containing `from - 1 day`).
- An appointment belongs to a period when its start lies inside that interval.

**Metrics:**

- `appointments`: bookings in the period whose status is not `cancelled` (`confirmed`, `done`, `no_show`), including upcoming ones when the period contains today or future days. `botAppointments` and `manualAppointments` split them by `source`; `noShows` counts `no_show`.
- `visits` and `revenue`: counted by the shared visit rule (`done`, or `confirmed` and already ended); `revenue` is the sum of the current service prices over visits (`0.00` without visits; upcoming bookings are not revenue, and appointments do not snapshot past prices).
- `days`: bookings (not `cancelled`) per local start day in `current`, split into `bot` and `manual`. Every day of `from..to` is present in order, with `0` on days without bookings.
- `services`: services with at least one booking in `current` (including inactive services), with `appointments` (bookings) and `revenue` (visits), ordered by `revenue` descending, `appointments` descending, `name` ascending, then `serviceId` ascending.
- `repeatClients` (`current` only): `clients` is the number of distinct clients with a booking in `current`; `repeatClients` is how many of them had at least one visit that started before the start of `current`.
- Percentages (`botPercent`, `noShowPercent`, `repeatClients.percent`) are rounded to the nearest integer (`Math.round(part * 100.0 / total)`) and are `null` (with the key present) when the base (`appointments` or `clients`) is `0`.

- `400` (`application/problem+json`, `INVALID_REQUEST`): `period` is not `week`, `month` or `quarter`; `date` is malformed or outside `2000-01-01..2100-12-31` (`date must be within 2000-01-01..2100-12-31`); `date` is given more than once (`date must be given once`).

### Activity

`GET /stats/activity?period=week&date=2019-03-13` returns busy hours, first response times and the conversation funnel for a calendar period in the master's time zone, using the same `period` and `date` rules, role access (`master` and `admin`) and `400` error cases as `/stats/overview`.

```json
{
  "period": "week",
  "from": "2019-03-11",
  "to": "2019-03-17",
  "previousFrom": "2019-03-04",
  "previousTo": "2019-03-10",
  "timeZone": "Asia/Tashkent",
  "busyHours": [
    {"weekday": 1, "appointments": [1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]},
    {"weekday": 2, "appointments": [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]}
  ],
  "firstResponse": {"medianSeconds": 83, "previousMedianSeconds": 90},
  "funnel": {"wrote": 2, "offeredTime": null, "booked": 1, "came": 1, "conversionPercent": 50, "handedToMaster": 1}
}
```

- `busyHours` (for the period `from..to`; only the first two rows are shown above, while every response always includes all 7 rows ordered from ISO weekday `1` = Monday to `7` = Sunday, each with 24 integer counts for local hours `0..23`): counts bookings whose status is not `cancelled` (`confirmed`, `done`, `no_show`, including upcoming ones) whose start lies inside `from..to` in `timeZone`, grouped by ISO weekday and local start hour (each booking is counted once, in its start hour).
- `firstResponse` (`medianSeconds` for the period `from..to`, `previousMedianSeconds` for the previous period `previousFrom..previousTo`): median reply delay in seconds (rounded to whole seconds) across client turns that start in the period. A turn start is an inbound message whose immediately preceding message in the same conversation across all history (ordered by `(created_at, id)`, including messages before the period) is not inbound or does not exist. Its reply is the earliest outgoing message (by the bot or the master) in that conversation strictly after the turn start, even if sent after the period ends. Turns without a reply are skipped; when no answered turn starts in a period, the value is `null` (with the key present).
- `funnel` (for the period `from..to`):
  - `wrote`: conversations with at least one inbound client message in the period.
  - `offeredTime`: always `null` (with the key present), because bot offers of times are not recorded yet.
  - `booked`: of `wrote`, conversations whose client has at least one booking with status not `cancelled` (any source, bot or manual) created in `[first inbound message of that conversation in the period, end of the period)`.
  - `came`: of `booked`, conversations with at least one visit among those qualifying bookings under the shared visit rule (`done`, or `confirmed` and already ended).
  - `conversionPercent`: rounded percent of `booked` among `wrote` (`Math.round(booked * 100.0 / wrote)`), or `null` (with the key present) when `wrote` is `0`.
  - `handedToMaster`: conversations where the master wrote a message in the period, counted independently of `wrote`.

Known limits:

- A client message that got no reply is not closed by the next client message, so the next message after a pause is not a new turn and its reply delay includes the whole gap.
- Any outgoing message counts as a reply, including a template sent on the bot's own initiative.
- A booking created after a period ends, when the client wrote in that period but not again in the next period before the booking was created, is counted in neither period (`booked` requires the booking to be created in the same period, after the client's first message in it).
