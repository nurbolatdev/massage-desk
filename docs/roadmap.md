# Roadmap

Vertical slices: every milestone ends with something the master can use. One task = one branch = one pull request into `develop`; commits follow Conventional Commits. 👤 marks steps only the owner can do (accounts, phone verification, payments, the pilot).

Live progress: [milestones](https://github.com/nurbolatdev/massage-desk/milestones) · [issues](https://github.com/nurbolatdev/massage-desk/issues)

## Overview

| Milestone | Result | Release | Tasks |
|---|---|---|---|
| [M0 · Foundation](#m0) | Repository, CI, database schema, API and app skeletons, docs | — | 7 |
| [M1 · Schedule](#m1) | The master runs the schedule in the app; admin panel basics; event log; deploy and APK | v0.1 | 23 |
| [M2 · Button bot](#m2) | Clients book themselves in WhatsApp with buttons; chats in the app and the admin panel | v0.2 | 7 |
| [M3 · AI assistant](#m3) | Free-text understanding, guardrails, evals, AI diagnostics | v0.3 | 6 |
| [M4 · Notifications & reports](#m4) | Push, reminders, morning summary, dashboard and reports | v0.4 | 4 |
| [M5 · Pilot → v1.0](#m5) | Two-week pilot, fixes, monitoring, system health, release | v1.0 | 4 |

## M0 · Foundation <a id="m0"></a>

Repository, CI, database schema, API and app skeletons, docs.

### M0-1 · Repository foundation

- **Branch:** `feature/infra-foundation`
- **Pull request:** `chore: repository foundation`
- **Commits:**
  1. `chore: add gitignore, editorconfig and gitattributes`
  1. `ci: add quality gate script and workflow`
  1. `chore(github): add pull request and issue templates`

### M0-2 · Spring Boot skeleton and database schema

- **Branch:** `feature/api-skeleton`
- **Pull request:** `feat(api): spring boot skeleton and database schema`
- **Depends on:** M0-1
- **Commits:**
  1. `feat(api): bootstrap spring boot 4.1 app with health endpoint`
  1. `feat(db): initial schema with supabase-only security migration`
  1. `test(db): verify the database rejects double booking`

### M0-3 · Free slot calculator

- **Branch:** `feature/api-slot-calculator`
- **Pull request:** `feat(schedule): free slot calculator`
- **Depends on:** M0-2
- **Commits:**
  1. `feat(schedule): free slot calculator`
  1. `test(schedule): working hours, breaks, bookings, notice and days off`

### M0-4 · WhatsApp webhook verification

- **Branch:** `feature/api-webhook-verify`
- **Pull request:** `feat(messaging): whatsapp webhook verification`
- **Depends on:** M0-2
- **Commits:**
  1. `feat(messaging): whatsapp webhook verification endpoint`
  1. `test(messaging): token, mode and missing parameters`

### M0-5 · Mobile app skeleton and brand

- **Branch:** `feature/mobile-skeleton`
- **Pull request:** `feat(mobile): expo app skeleton and brand`
- **Depends on:** M0-1
- **Commits:**
  1. `build: npm workspaces with a shared typescript package`
  1. `feat(mobile): expo router app with tabs, theme and today screen`
  1. `feat(brand): logo sources, generator and app icons`

### M0-6 · Documentation and roadmap

- **Branch:** `feature/docs-foundation`
- **Pull request:** `docs: readme, architecture and roadmap`
- **Depends on:** M0-2…M0-5
- **Commits:**
  1. `docs: readme with logo and contributing guide`
  1. `docs: architecture, data model, api and integrations`
  1. `docs: roadmap with tasks, commits and pull requests`

### M0-7 · Accounts: Supabase dev and prod, Expo, Meta Business 👤

Owner step, no code.

## M1 · Schedule <a id="m1"></a>

The master runs the schedule in the app; admin panel basics; event log; deploy and APK. Ends with release **v0.1**.

### M1-1 · Connect Supabase dev, seed data

- **Branch:** `feature/db-supabase-dev`
- **Pull request:** `feat(db): supabase dev project and seed data`
- **Depends on:** M0-7
- **Commits:**
  1. `feat(db): dev seed for services and working hours`
  1. `docs(db): connecting to the supabase project`
  1. `test(db): seed loads on an empty database`

### M1-2 · Event log and observability tables

- **Branch:** `feature/db-observability`
- **Pull request:** `feat(db): events, ai runs and webhook logs`
- **Depends on:** M1-1
- **Commits:**
  1. `feat(db): events, ai_runs and webhook_logs tables`
  1. `feat(api): domain event recorder`
  1. `test(api): events are written in the same transaction`

### M1-3 · Domain model and repositories

- **Branch:** `feature/api-domain-model`
- **Pull request:** `feat(api): domain model and repositories`
- **Depends on:** M0-2
- **Commits:**
  1. `feat(api): jpa entities for clients, services and schedule`
  1. `feat(api): appointment entity with time range mapping`
  1. `test(api): repositories against postgres`

### M1-4 · Authentication and roles

- **Branch:** `feature/api-security`
- **Pull request:** `feat(api): supabase jwt authentication and roles`
- **Depends on:** M1-3
- **Commits:**
  1. `feat(api): resource server with supabase jwks`
  1. `feat(api): roles from staff profiles`
  1. `test(api): 401 without token, 403 for wrong role`

### M1-5 · API contract and generated types

- **Branch:** `feature/api-contract`
- **Pull request:** `feat(api): openapi contract and typescript types`
- **Depends on:** M1-4
- **Commits:**
  1. `feat(api): openapi document with springdoc`
  1. `build: generate typescript types into packages/api-types`
  1. `ci: fail when generated types are out of date`

### M1-6 · Free slots endpoint

- **Branch:** `feature/api-slots`
- **Pull request:** `feat(schedule): free slots endpoint`
- **Depends on:** M1-3, M1-4
- **Commits:**
  1. `feat(schedule): schedule repository queries for a day`
  1. `feat(schedule): GET /slots`
  1. `test(schedule): slots endpoint with time off and bookings`

### M1-7 · Appointments API

- **Branch:** `feature/api-appointments`
- **Pull request:** `feat(booking): create, reschedule and cancel appointments`
- **Depends on:** M1-2, M1-6
- **Commits:**
  1. `feat(booking): create appointment with conflict handling`
  1. `feat(booking): reschedule, cancel and no-show`
  1. `feat(booking): record domain events`
  1. `test(booking): concurrent booking returns 409`
- **Follow-up ([#65](https://github.com/nurbolatdev/massage-desk/issues/65)):**
  - **Branch:** `feature/api-idempotency`
  - **Pull request:** `feat(api): idempotency key for appointments`
  - **Commits:**
    1. `feat(booking): idempotency keys table`
    1. `feat(booking): idempotency key entity and repository`
    1. `feat(booking): replay a create with the same idempotency key`
    1. `feat(booking): Idempotency-Key header on create`
    1. `test(booking): lost response and parallel retries with one key`
    1. `docs: idempotency key for appointments`
    1. `fix(booking): normalize request start to microseconds`
    1. `test(booking): replay with a fractional microsecond start`
    1. `docs: roadmap commit list for idempotency key`
  - **Mobile:**
    - **Branch:** `feature/mobile-idempotency-key`
    - **Pull request:** `feat(mobile): idempotency key for new appointments` (closes the issue)
    - **Commits:**
      1. `feat(mobile): own message for an already saved booking`
      1. `feat(mobile): send an idempotency key with new appointments`
      1. `docs: idempotency key in the mobile app`
- **Follow-up ([#59](https://github.com/nurbolatdev/massage-desk/issues/59)):**
  - **Branch:** `feature/api-appointment-by-id`
  - **Pull request:** `feat(booking): get appointment by id`
  - **Commits:**
    1. `feat(booking): read one appointment with names`
    1. `feat(booking): GET /appointments/{id}`
    1. `docs: appointment by id`
  - **Mobile:**
    - **Branch:** `feature/mobile-card-by-id`
    - **Pull request:** `feat(mobile): open the appointment card by id` (closes the issue)
    - **Commits:**
      1. `feat(mobile): load one appointment by id`
      1. `feat(mobile): find the appointment by id when the day does not have it`
      1. `feat(mobile): open the card and reschedule without a day`
      1. `test(mobile): retry after a lost booking response`
      1. `docs: appointment card by id in the mobile app`

### M1-8 · Clients and settings API

- **Branch:** `feature/api-clients-settings`
- **Pull request:** `feat(api): clients, services and working hours`
- **Depends on:** M1-4
- **Commits:**
  1. `feat(clients): list, search and notes`
  1. `feat(settings): services, working hours and time off`
  1. `test(api): validation and role checks`

### M1-9 · Sign-in

- **Branch:** `feature/mobile-auth`
- **Pull request:** `feat(mobile): sign-in and session`
- **Depends on:** M1-4
- **Commits:**
  1. `test(mobile): jest-expo setup`
  1. `feat(mobile): supabase auth client with secure storage`
  1. `feat(mobile): design tokens, button and brand logo`
  1. `feat(mobile): text field and sign-in error messages`
  1. `feat(mobile): sign-in screen`
  1. `feat(mobile): guard routes without a session`
  1. `feat(mobile): sign out with confirmation`
  1. `docs(mobile): sign-in, session and tests`

### M1-10 · Data layer, realtime, offline

- **Branch:** `feature/mobile-data-layer`
- **Pull request:** `feat(mobile): data layer with realtime and offline cache`
- **Depends on:** M1-5, M1-9
- **Commits:**
  1. `feat(appointments): appointments of local days with names`
  1. `feat(appointments): list endpoint`
  1. `feat(mobile): api client from generated types`
  1. `feat(mobile): query cache persisted for offline`
  1. `feat(mobile): schedule queries in the master's time zone`
  1. `feat(mobile): today schedule from the api with loading and offline states`
  1. `feat(mobile): realtime updates for appointments`
  1. `test(mobile): data layer tests` (jest-expo is set up in M1-9)
  1. `docs(mobile): data layer, realtime and offline`
  1. `fix(mobile): crash-free online hook and disabled write button offline`
  1. `refactor(mobile): review cleanups for the data layer`
  1. `fix(mobile): legible disabled button on a light card`

### M1-11 · Today on real data

- **Branch:** `feature/mobile-today`
- **Pull request:** `feat(mobile): today screen on real data`
- **Depends on:** M1-10
- **Commits:**
  1. `feat(mobile): design tokens for the today screen`
  1. `feat(mobile): clock that ticks every minute and on resume`
  1. `feat(mobile): today schedule model with next client and free gaps`
  1. `feat(mobile): appointment and free-time rows from the mockups`
  1. `feat(mobile): green next-client card`
  1. `feat(mobile): today screen layout from the mockups`
  1. `feat(mobile): tomorrow summary and bot switch-on data`
  1. `feat(mobile): empty and bot-off states`
  1. `test(mobile): next client selection`
  1. `docs: today task commits in the roadmap`
  1. `fix(mobile): align today screen with the mockups`
  1. `fix(mobile): review follow-ups for the today screen`
  1. `docs: list the last today fix in the roadmap`
  1. `fix(mobile): warn when the today schedule failed to refresh`
  1. `fix(mobile): pressed state for the bot switch-on button`
  1. `docs: today screen status and deferred items in the roadmap`
  1. `fix(mobile): refresh warning only when appointments failed`

### M1-12 · Appointment card

- **Branch:** `feature/mobile-appointment`
- **Pull request:** `feat(mobile): appointment card`
- **Depends on:** M1-7, M1-11
- **Also (from M1-11):** opening the appointment card from the rows and the next-client card on Today.
- **Commits:**
  1. `feat(mobile): design tokens and danger confirm for the appointment card`
  1. `feat(mobile): appointment and client data for the card`
  1. `feat(mobile): cancel and no-show requests`
  1. `feat(mobile): appointment card texts and helpers`
  1. `feat(mobile): appointment card building blocks`
  1. `feat(mobile): appointment card screen`
  1. `feat(mobile): open the appointment card from today`
  1. `feat(mobile): client note texts and quick phrases`
  1. `feat(mobile): appointment details and notes`
  1. `feat(mobile): confirmation flow for destructive actions`
  1. `feat(mobile): cancel and no-show with confirmation`
  1. `test(mobile): destructive actions need confirmation`
  1. `docs: appointment card commits in the roadmap`
  1. `fix(mobile): fail fast offline, wait for settings, note sheet spacing`
  1. `refactor(mobile): keep sheet texts on close, use theme sizes`
  1. `fix(mobile): quick phrases match whole note parts only`
  1. `refactor(mobile): one refresh error field`
  1. `refactor(mobile): type lastAsked as AppointmentAction`
  1. `fix(mobile): no status chip for a confirmed appointment`
  1. `fix(mobile): note phrases handle line breaks and separators`
  1. `refactor(mobile): status chip helper with tests`
  1. `fix(mobile): keep line breaks when removing a note phrase`
- **Follow-up ([#66](https://github.com/nurbolatdev/massage-desk/issues/66)):**
  - **Branch:** `feature/mobile-reschedule`
  - **Pull request:** `feat(mobile): reschedule an appointment`
  - **Commits:**
    1. `feat(mobile): reschedule request and hook`
    1. `feat(mobile): reschedule texts and error kinds`
    1. `refactor(mobile): confirmation flow for any action kind`
    1. `feat(mobile): reschedule building blocks`
    1. `feat(mobile): reschedule screen`
    1. `feat(mobile): reschedule from the appointment card`
    1. `test(mobile): reschedule keeps taken time out of reach`
    1. `docs: reschedule in the roadmap and mobile guide`
    1. `fix(mobile): no flash of not found after reschedule`
    1. `fix(mobile): freeze the reschedule screen before the request`

### M1-13 · Manual booking

- **Branch:** `feature/mobile-new-appointment`
- **Pull request:** `feat(mobile): manual booking`
- **Depends on:** M1-7, M1-10, M1-11
- **Also (from M1-11):** the «Записать клиента» button on Today and the «Запись создана» confirmation with «Отменить».
- **Commits:**
  1. `feat(mobile): booking requests`
  1. `feat(mobile): booking data hooks`
  1. `feat(mobile): booking texts and day and time helpers`
  1. `feat(mobile): booking form state`
  1. `feat(mobile): client search helpers`
  1. `feat(mobile): booked notice texts and store`
  1. `feat(mobile): booking tokens, button icon and offline text`
  1. `feat(mobile): client picker with search`
  1. `feat(mobile): service step`
  1. `feat(mobile): service, day and free time steps`
  1. `feat(mobile): new appointment screen`
  1. `feat(mobile): book a client from today`
  1. `test(mobile): busy time cannot be chosen`
  1. `docs: manual booking in the roadmap and mobile guide`
  1. `fix(mobile): client search never shows an unchecked state`
  1. `fix(mobile): single submit and clean state after booking errors`
  1. `docs: align the manual booking notes with the behaviour`
  1. `refactor(mobile): name the booking skeleton height`
  1. `fix(mobile): existing client wins over the new client choice`
  1. `test(mobile): booking cache and debounce guards`
  1. `refactor(mobile): derive the booking skeleton height`
  1. `docs: manual booking commits in the roadmap`
  1. `fix(mobile): booked notice shows the client the server booked`
  1. `docs: grey disabled button in the design rules`
  1. `docs: manual booking review commits in the roadmap`
  1. `docs: limit the grey disabled rule to the primary button`
  1. `test(mobile): picked client name in the booked notice`
  1. `docs: manual booking review commits in the roadmap, part 2`

### M1-14 · Calendar

Split into four pull requests (about 1200 lines in total) and a follow-up for card depth.

**Part 1**

- **Branch:** `feature/mobile-calendar`
- **Pull request:** `feat(mobile): week calendar`
- **Depends on:** M1-11
- **Commits:**
  1. `feat(mobile): week calendar logic`
  1. `feat(mobile): week strip and calendar header`
  1. `feat(mobile): week view`
  1. `docs: week calendar in the roadmap and mobile guide`

**Part 2**

- **Branch:** `feature/mobile-calendar-month`
- **Pull request:** `feat(mobile): month calendar with day counts`
- **Issue:** #69
- **Commits:**
  1. `fix(mobile): no day summary while the week is loading`
  1. `fix(mobile): 48 dp touch area for week days`
  1. `feat(mobile): month calendar logic`
  1. `feat(mobile): segmented control`
  1. `feat(mobile): month grid and day card`
  1. `feat(mobile): month view with day counts`
  1. `docs: month calendar in the roadmap and mobile guide`

**Part 3**

- **Branch:** `feature/mobile-calendar-days-off`
- **Pull request:** `feat(mobile): days off in the calendar`
- **Issue:** #70
- **Commits:**
  1. `feat(mobile): time off query`
  1. `refactor(mobile): rename the calendar range label`
  1. `feat(mobile): days off logic for the calendar`
  1. `feat(mobile): days off in the calendar`
  1. `feat(mobile): book from the calendar day`
  1. `test(mobile): days off are shown as closed`
  1. `docs: days off in the roadmap and mobile guide`
  1. `fix(mobile): calendar days off review fixes`
  1. `refactor(mobile): calendar days off polish`

**Part 4**

- **Branch:** `feature/mobile-calendar-polish`
- **Pull request:** `feat(mobile): calendar polish`
- **Issue:** #71
- **Commits:**
  1. `fix(mobile): calendar skeleton without the heading bar`
  1. `test(mobile): unmount the calendar before going back online`
  1. `test(mobile): appointment refetch never asks without dates`
  1. `refactor(mobile): booking notice bar for the tab screens`
  1. `feat(mobile): booking notice on the calendar`
  1. `feat(mobile): calendar opens on today after another tab`
  1. `docs: calendar polish in the roadmap and mobile guide`
  1. `fix(mobile): booking notice expires while the tab is hidden`
  1. `fix(mobile): do not draw an expired booking notice`

**Part 5**

- **Branch:** `feature/mobile-depth-level-1`
- **Pull request:** `feat(mobile): level 1 depth on every card`
- **Issue:** #74
- **Commits:**
  1. `docs: level 1 depth on every mobile card`
  1. `feat(mobile): level 1 depth token and surface`
  1. `refactor(mobile): cards on the shared surface`
  1. `feat(mobile): level 1 depth on the day card and empty cards`
  1. `test(mobile): guard level 1 depth in the theme`
  1. `docs: card depth in the roadmap and mobile guide`
  1. `test(mobile): stricter depth guard`
  1. `fix(mobile): depth guard ignores comments`

### M1-15 · Days off and vacation

Split into two pull requests. Weekly days off belong to the working-hours editor, not to this task.

**Part 1**

- **Branch:** `feature/mobile-time-off`
- **Pull request:** `feat(mobile): days off and vacation`
- **Depends on:** M1-8, M1-10
- **Commits:**
  1. `feat(mobile): time off request with conflict details`
  1. `feat(mobile): mark a day off`
  1. `feat(mobile): confirm closing days with appointments`
  1. `feat(mobile): vacation range`
  1. `test(mobile): time off form validation`
  1. `docs: days off and vacation`

**Part 2**

- **Branch:** `feature/mobile-time-off-list`
- **Pull request:** `feat(mobile): list and remove days off`
- **Depends on:** part 1
- **Commits:**
  1. `feat(mobile): upcoming time off query`
  1. `feat(mobile): upcoming days off list`
  1. `feat(mobile): remove a day off`
  1. `feat(mobile): days off summary in settings`
  1. `docs: days off list and removal`

### M1-16 · Admin panel skeleton

- **Branch:** `feature/admin-skeleton`
- **Pull request:** `feat(admin): admin panel skeleton`
- **Depends on:** M1-5
- **Commits:**
  1. `chore(admin): vite react workspace with checks`
  1. `feat(admin): vite react app with brand theme`
  1. `feat(admin): base controls in brand style`
  1. `feat(admin): page states and confirm dialog`
  1. `feat(admin): supabase session with remember-me storage`
  1. `feat(admin): role check and sign-in messages`
  1. `feat(admin): typed api client with bearer token`
  1. `feat(admin): sign-in page and session`
  1. `feat(admin): staff role check on every page`
  1. `feat(admin): admin-only routes for all sections`
  1. `feat(admin): navigation for all sections`
  1. `ci: admin checks in the gate`
  1. `docs(admin): skeleton status and setup`
  1. `fix(admin): align states, buttons and phone menu with the mockups`
  1. `fix(admin): stricter design guard and session cleanup`
  1. `fix(admin): phone padding on the not-found page`
  1. `fix(admin): offline state when the session is not refreshed`

### M1-17 · Admin: schedule

Split into eight pull requests.

**Pull request 1 of 8**

- **Branch:** `feature/admin-schedule`
- **Pull request:** `feat(admin): schedule data layer and api cors`
- **Depends on:** M1-7, M1-16
- **Commits:**
  1. `feat(api): cors for the admin origin`
  1. `refactor(shared): day helpers for mobile and admin`
  1. `feat(admin): schedule data layer`
  1. `docs: admin schedule split into four pull requests`
- **Also (from M1-16):** CORS allows only the admin origin from an environment variable, never "*". Done in this pull request.

**Pull request 2 of 8**

- **Branch:** `feature/admin-schedule-calendar`
- **Pull request:** `feat(admin): schedule week calendar`
- **Commits:**
  1. `test(admin): component tests with jsdom`
  1. `feat(admin): schedule calendar logic`
  1. `feat(admin): week grid of the schedule`
  1. `feat(admin): schedule page with week calendar`
  1. `docs: admin week calendar and schedule split`

**Pull request 3 of 8**

- **Branch:** `feature/admin-schedule-day`
- **Pull request:** `feat(admin): schedule day view`
- **Commits:**
  1. `feat(admin): day schedule logic`
  1. `refactor(admin): day column shared by schedule grids`
  1. `feat(admin): day grid of the schedule`
  1. `feat(admin): schedule day view`
  1. `docs: admin schedule day view`

**Pull request 4 of 8**

- **Branch:** `feature/admin-schedule-reschedule`
- **Pull request:** `feat(admin): calendar with drag-and-drop reschedule`
- **Commits:**
  1. `feat(admin): reschedule drop target`
  1. `feat(admin): reschedule texts`
  1. `feat(admin): reschedule confirm dialog`
  1. `feat(admin): drag layer for the schedule grids`
  1. `feat(admin): calendar with drag-and-drop reschedule`
  1. `test(admin): reschedule conflict is shown`
  1. `docs: admin drag-and-drop reschedule`

**Pull request 5 of 8**

- **Branch:** `feature/admin-appointment-actions`
- **Pull request:** `feat(admin): appointment actions panel`
- **Commits:**
  1. `feat(admin): destructive buttons and confirm dialog options`
  1. `feat(admin): cancel and no-show data`
  1. `feat(admin): cancel and no-show confirm dialog`
  1. `feat(admin): cancel and no-show from the appointment panel`
  1. `docs: admin cancel and no-show`

**Pull request 6 of 8**

- **Branch:** `feature/admin-appointment-reschedule`
- **Pull request:** `feat(admin): reschedule from the appointment panel`
- **Commits:**
  1. `feat(admin): reschedule time data`
  1. `feat(admin): day and time picker`
  1. `feat(admin): reschedule from the appointment panel`
  1. `docs: admin reschedule from the appointment panel`

**Pull request 7 of 8**

- **Branch:** `feature/admin-working-hours`
- **Pull request:** `feat(admin): working hours data and conflict dialog`
- **Commits:**
  1. `feat(admin): appointment conflicts in api errors`
  1. `feat(admin): working hours draft and checks`
  1. `feat(admin): save working hours`
  1. `feat(admin): working hours conflict dialog`
  1. `docs: admin working hours split`
  1. `fix(admin): working hours review fixes`

**Pull request 8 of 8**

- **Branch:** `feature/admin-working-hours-editor`
- **Pull request:** `feat(admin): working hours editor`
- **Commits:**
  1. `feat(admin): working hours day row`
  1. `feat(admin): working hours editor`
  1. `feat(admin): working hours view on the schedule page`
  1. `docs: admin working hours editor`
  1. `fix(admin): working hours editor review fixes`

### M1-18 · Admin: clients

Split into five pull requests: the clients table, the client profile with notes, client visits and stats in the API, the client history and stats in the client card, and the visit columns, filters and subtitle in the clients table with Show more in the client history.

**Pull request 1 of 5**

- **Branch:** `feature/admin-clients`
- **Pull request:** `feat(admin): clients`
- **Depends on:** M1-8, M1-16
- **Commits:**
  1. `feat(admin): clients list data`
  1. `feat(admin): clients table`
  1. `feat(admin): clients table with search`
  1. `docs: admin clients table`
  1. `fix(admin): clients table review fixes`
  1. `fix(admin): clients table layout and formatting`

**Pull request 2 of 5**

- **Branch:** `feature/admin-client-profile`
- **Pull request:** `feat(admin): client profile with notes`
- **Depends on:** pull request 1 of 5
- **Commits:**
  1. `feat(admin): client note data`
  1. `feat(admin): client note editor`
  1. `feat(admin): client profile panel`
  1. `feat(admin): select a client in the table`
  1. `docs: admin client profile`

**Pull request 3 of 5**

- **Branch:** `feature/api-client-visits`
- **Pull request:** `feat(api): client visits and stats`
- **Depends on:** M1-8
- **Commits:**
  1. `feat(api): client visits`
  1. `feat(api): client stats`
  1. `feat(api): client stats in the list`
  1. `docs: client visits api`

**Pull request 4 of 5**

- **Branch:** `feature/admin-client-history`
- **Pull request:** `feat(admin): client history and stats`
- **Depends on:** pull requests 2 and 3
- **Commits:**
  1. `feat(admin): client visits data`
  1. `feat(admin): client stats tiles`
  1. `feat(admin): client visit history`
  1. `docs: admin client history and stats`
  1. `fix(admin): client card review fixes`

**Pull request 5 of 5**

- **Branch:** `feature/admin-clients-filters`
- **Pull request:** `feat(admin): clients table columns and filters`
- **Depends on:** pull request 4 of 5
- **Commits:**
  1. `feat(admin): clients list stats data`
  1. `feat(admin): clients table columns`
  1. `feat(admin): clients filters and summary`
  1. `feat(admin): client history show more`
  1. `docs: admin client visits`

### M1-19 · Admin: services and settings

Split into three pull requests: the services list, adding and editing services, and the address and time zone.

- **Also (from M1-16):** the server forbids user management for master: there is no user API yet, and when one is added it lives under `/admin/**`, which is admin-only and covered by a test.

**Pull request 1 of 3**

- **Branch:** `feature/admin-settings`
- **Pull request:** `feat(admin): services list`
- **Depends on:** M1-8, M1-16
- **Commits:**
  1. `feat(admin): services data`
  1. `feat(admin): settings page with services`
  1. `docs: admin services list`
  1. `fix(admin): settings review fixes`

**Pull request 2 of 3**

- **Branch:** `feature/admin-services-edit`
- **Pull request:** `feat(admin): services and prices`
- **Depends on:** pull request 1 of 3
- **Commits:**
  1. `feat(admin): service form data`
  1. `feat(admin): service dialog`
  1. `feat(admin): services and prices`
  1. `docs: admin services editing`
  1. `fix(admin): service dialog review fixes`

**Pull request 3 of 3**

- **Branch:** `feature/admin-business-settings`
- **Pull request:** `feat(admin): business settings and time zone`
- **Depends on:** pull request 2 of 3
- **Commits:**
  1. `feat(admin): business settings data`
  1. `feat(admin): conflict dialog with custom copy`
  1. `feat(admin): address and time zone form`
  1. `feat(admin): business settings and time zone`
  1. `docs: admin settings`
  1. `fix(admin): settings review fixes`

### M1-20 · Deploy API

- **Branch:** `feature/infra-deploy`
- **Pull request:** `feat(infra): deploy api to render`
- **Depends on:** M1-7
- **Commits:**
  1. `build(api): container image`
  1. `feat(infra): render blueprint for the api`
  1. `docs(infra): production setup and secrets`
  1. `docs(infra): wait for readiness in local run`

### M1-21 · Android build (APK)

- **Branch:** `feature/mobile-apk`
- **Pull request:** `feat(mobile): android build profiles`
- **Depends on:** M1-20
- **Commits:**
  1. `build(mobile): eas build profiles`
  1. `feat(mobile): over-the-air updates`
  1. `docs(mobile): installing the app on a phone`
  1. `docs(mobile): publish updates for android only`

### M1-22 · Pilot M1: a week with the master 👤

Owner step, no code.
- **Depends on:** M1-21, M1-23

### M1-23 · Breaks on Today

Today shows a break between working blocks as free time; read the working hours and show the break as a break.

- **Branch:** `feature/mobile-today-breaks`
- **Pull request:** `fix(mobile): show breaks on today`
- **Depends on:** M1-11
- **Issue:** #55
- **Commits:**
  1. `feat(mobile): working hours of the master's day`
  1. `feat(mobile): break row`
  1. `fix(mobile): show a break instead of free time on today`
  1. `test(mobile): a break is not shown as free time`
  1. `docs: breaks on today`
- **Follow-up ([#79](https://github.com/nurbolatdev/massage-desk/issues/79)):**
  - **Branch:** `feature/mobile-calendar-breaks`
  - **Pull request:** `fix(mobile): show breaks in the calendar`
  - **Commits:**
    1. `feat(mobile): working hours for the calendar`
    1. `fix(mobile): show a break instead of free time in the calendar`
    1. `test(mobile): a break is not free time in the calendar`
    1. `docs: breaks in the calendar`

### M1-24 · Default services and services in the app

A new database starts with three default services, and the master manages services in the app.

**Pull request 1 of 4**

- **Branch:** `feature/api-default-services`
- **Pull request:** `feat(db): default services on an empty catalogue`
- **Depends on:** M1-3, M1-8
- **Commits:**
  1. `test(api): helper to remove default services in bot tests`
  1. `feat(db): default services on an empty catalogue`
  1. `refactor(db): dev seed relies on the default services`
  1. `docs: default services`
  1. `docs: fix default services roadmap and seed comment`
  1. `docs(db): clarify when the default services appear`

**Pull request 2 of 4**

- **Branch:** `feature/mobile-services-data`
- **Pull request:** `feat(mobile): services data layer`
- **Depends on:** pull request 1 of 4
- **Commits:**
  1. `feat(mobile): service formatting and API calls`
  1. `feat(mobile): service form validation and texts`
  1. `feat(mobile): service hooks with cache refresh`
  1. `fix(mobile): refresh appointment cards after a service change`

**Pull request 3 of 4**

- **Branch:** `feature/mobile-services-list`
- **Pull request:** `feat(mobile): services list in settings`
- **Depends on:** pull request 2 of 4
- **Commits:**
  1. `feat(mobile): services list texts and summary`
  1. `feat(mobile): service screen route placeholder`
  1. `refactor(mobile): shared dashed add button`
  1. `feat(mobile): services list screen`
  1. `feat(mobile): services row in settings`
  1. `docs: services list in the app`
  1. `fix(mobile): address review of the services list`

**Pull request 4 of 4**

- **Branch:** `feature/mobile-services-edit`
- **Pull request:** `feat(mobile): add and edit a service`
- **Depends on:** pull request 3 of 4
- **Commits:**
  1. `feat(mobile): switch control and text field suffix and error`
  1. `feat(mobile): duration chips and service screen texts`
  1. `feat(mobile): new service screen`
  1. `feat(mobile): edit a service and hide or restore it`
  1. `fix(mobile): address review of the service form`
  1. `fix(mobile): go back to the services list and tidy the service form`

## M2 · Button bot <a id="m2"></a>

Clients book themselves in WhatsApp with buttons; chats in the app and the admin panel. Ends with release **v0.2**.

### M2-1 · Meta app, phone number and tokens 👤

Owner step, no code.
- **Depends on:** M0-7

### M2-2 · Incoming messages webhook

- **Branch:** `feature/bot-inbound`
- **Pull request:** `feat(messaging): signed webhook deliveries`
- **Depends on:** M2-1, M1-2
- **Issue:** #129
- **Commits:**
  1. `feat(messaging): signature verification`
  1. `feat(messaging): webhook delivery log`
  1. `feat(messaging): accept signed webhook deliveries`
  1. `docs: signed webhook deliveries`
- **Then:** `feature/bot-inbound-messages` — `feat(messaging): incoming whatsapp messages` (closes the issue)
  1. `test(messaging): oversized body is refused before it is read`
  1. `feat(messaging): read incoming messages from webhook payloads`
  1. `feat(clients): find or create a client by phone`
  1. `feat(messaging): store messages and conversations`
  1. `feat(messaging): process signed deliveries`
  1. `feat(messaging): idempotency by message id`
  1. `test(messaging): duplicate deliveries are ignored`
  1. `docs: incoming whatsapp messages`

### M2-3 · Sending messages

- **Branch:** `feature/bot-outbound`
- **Pull request:** `feat(messaging): whatsapp client`
- **Depends on:** M2-2
- **Issue:** #152
- **Commits:**
  1. `feat(messaging): outbound message types`
  1. `feat(messaging): whatsapp request bodies`
  1. `feat(messaging): whatsapp api settings`
  1. `feat(messaging): send text, buttons and lists`
  1. `docs: whatsapp client`
- **Then:** `feature/bot-outbound-window` — `feat(messaging): 24-hour window rules` (closes the issue)
  1. `feat(messaging): 24-hour window rules`
  1. `feat(messaging): store outgoing messages`
  1. `feat(messaging): send messages within the window`
  1. `test(messaging): template required outside the window`
  1. `docs: 24-hour window and outgoing messages`

### M2-4 · Booking flow with buttons

- **Branch:** `feature/bot-booking-flow`
- **Pull request:** `feat(bot): conversation state machine`
- **Depends on:** M2-3, M1-7
- **Issue:** #155
- **Commits:**
  1. `test(messaging): split outbound message tests`
  1. `fix(messaging): outbound review follow-ups`
  1. `feat(messaging): button and list replies reach listeners`
  1. `feat(bot): conversation state storage`
  1. `feat(bot): menu and service list replies`
  1. `feat(bot): conversation state machine`
  1. `feat(bot): service list from the menu`
  1. `docs: bot state and button replies`
- **Then:** `feature/bot-booking-selection` — `feat(bot): service, day and time selection` (issue #157)
  1. `feat(bot): day and time lists`
  1. `feat(bot): service and day selection`
  1. `feat(bot): time selection`
  1. `feat(bot): booking confirmation`
  1. `test(bot): full booking conversation`
  1. `docs: bot booking`
- **Then:** `feature/bot-reschedule-cancel` — `feat(bot): cancel from the menu` (issue #158, part 1)
  1. `fix(bot): bind confirmation to the service`
  1. `refactor(bot): move list replies to their own class`
  1. `feat(bot): upcoming appointments in the menu`
  1. `feat(bot): cancel`
  1. `test(bot): cancel conversations`
  1. `docs: cancel from the menu`
- **Then:** `feature/bot-reschedule` — `feat(bot): reschedule` (closes #158 and #155)
  1. `refactor(bot): day and time lists for a moving appointment`
  1. `feat(bot): move button and appointment pick`
  1. `feat(bot): new time for an upcoming appointment`
  1. `feat(bot): reschedule`
  1. `test(bot): reschedule conversations`
  1. `docs: bot reschedule`
- **Then:** `feature/api-free-days` — `perf(bot): free days in one pass` (issue #180)
  1. `refactor(schedule): read free time of a day range once`
  1. `test(schedule): free time reads the same statements for any number of days`
  1. `perf(bot): free days in one pass`
  1. `docs: free days in one pass`

### M2-5 · Chats and take-over

- **Branch:** `feature/api-conversations`
- **Pull request:** `feat(api): conversations and human mode`
- **Depends on:** M2-3, M1-11
- **Also (from M1-11):** the «… ждут вашего ответа» banner on Today and the badge on the Chats tab (in `feature/mobile-chats-data`).
- **Issue:** #182
- **Commits:**
  1. `feat(messaging): conversation read model`
  1. `feat(api): conversation list and waiting count`
  1. `feat(api): one conversation`
  1. `feat(api): human mode of a conversation`
  1. `docs: conversations api and human mode`
- **Then:** `feature/api-conversation-messages` — `feat(api): messages and master replies`
  - Message history and text replies from the master; a reply switches the conversation to the master.
  - **Commits:**
    1. `feat(messaging): order messages by arrival`
    1. `feat(api): message history of a conversation`
    1. `feat(api): reply to a client as the master`
    1. `docs: messages api and message order`
- **Then:** `feature/mobile-chats-data` — `feat(mobile): waiting banner and chats badge`
  - Conversation data with live updates, the banner on Today and the badge on the Chats tab.
  - **Commits:**
    1. `refactor(mobile): realtime subscription for any table`
    1. `feat(mobile): waiting count with live updates`
    1. `feat(mobile): waiting banner on today`
    1. `feat(mobile): waiting badge on the chats tab`
    1. `docs: waiting banner and chats badge`
    1. `fix(mobile): refresh the waiting count on today`
- **Then:** `feature/mobile-chats-list` — `feat(mobile): chat list`
  - The list of conversations, the waiting ones first: data, row texts and row components.
  - **Commits:**
    1. `feat(mobile): conversation list data`
    1. `feat(mobile): chat row texts and list states`
    1. `feat(mobile): full-width segmented control`
    1. `feat(mobile): chat rows`
    1. `fix(mobile): chat list errors and phone wrapping`
- **Then:** `feature/mobile-chats-screen` — `feat(mobile): chat list screen`
  - The Chats tab with the list, the filter and its states.
  - **Commits:**
    1. `feat(mobile): chat list screen`
    1. `docs: chat list`
- **Then:** `feature/mobile-chat` — `feat(mobile): conversation data`
  - The conversation, its message history, the client's next appointment, the bot or master switch and all texts.
  - **Commits:**
    1. `refactor(mobile): shared paging logic`
    1. `feat(mobile): conversation and message requests`
    1. `feat(mobile): conversation hooks`
    1. `feat(mobile): conversation texts and view data`
    1. `docs: split of the conversation screen`
    1. `fix(mobile): keep the open chat fresh`
- **Then:** `feature/mobile-chat-components` — `feat(mobile): conversation components`
  - The header with the bot or master switch, message bubbles, day labels and notices.
  - **Commits:**
    1. `feat(mobile): segment colours and disabled state`
    1. `feat(mobile): conversation header`
    1. `feat(mobile): message bubbles`
    1. `feat(mobile): conversation notices`
    1. `docs: commits of the conversation components`
- **Then:** `feature/mobile-chat-screen` — `feat(mobile): conversation screen`
  - Reading a conversation and choosing who answers; chat rows open it.
  - **Commits:**
    1. `refactor(mobile): shared show more button`
    1. `feat(mobile): message list`
    1. `feat(mobile): conversation screen`
    1. `feat(mobile): open a conversation from the chat list`
    1. `docs: conversation screen`
- **Then:** `feature/mobile-chat-reply` — `feat(mobile): reply sending`
  - Sending a reply, its outcome and no accidental repeats.
  - **Commits:**
    1. `feat(mobile): send a message request`
    1. `feat(mobile): reply outcome and repeat rules`
    1. `feat(mobile): reply hook without accidental repeats`
    1. `docs: split of the reply`
    1. `fix(mobile): ask before resending an unconfirmed reply`
    1. `fix(mobile): keep asking while a reply is unconfirmed`
    1. `fix(mobile): keep the unconfirmed reply text in step with the history`
- **Then:** `feature/mobile-chat-composer` — `feat(mobile): reply as the master`
  - The reply field and quick replies.
  - **Commits:**
    1. `feat(mobile): reply panel`
    1. `feat(mobile): reply from the conversation screen`
    1. `feat(mobile): keep the reply field above the keyboard`
    1. `docs: reply as the master`
    1. `fix(mobile): keep the unconfirmed reply warning after a quick reply`
    1. `docs: repeat and quick reply rules`
    1. `fix(mobile): keep the unknown reply after a refused repeat`
- **Then:** `feature/mobile-chat-templates` — `feat(mobile): whatsapp templates`
  - Choosing and sending a template; depends on templates approved by Meta.

### M2-6 · Admin: conversations and webhook diagnostics

- **Branch:** `feature/admin-conversations`
- **Pull request:** `feat(admin): conversations with filters`
- **Depends on:** M2-2, M1-16
- **Commits:**
  1. `feat(api): filter conversations by waiting and human mode`
  1. `refactor(admin): shared filter chips and bare page states`
  1. `feat(admin): conversation list data`
  1. `feat(admin): conversation list rows`
  1. `docs: admin conversations and the split of the section`
- **Then:** `feature/admin-conversations-page` — `feat(admin): conversations page`
  - The list with the filters, loading more and all page states in the Conversations section.
  - **Commits:**
    1. `feat(admin): conversations with filters`
- **Then:** `feature/admin-conversation-view` — `feat(admin): conversation with message history`
  - The read-only panel with one conversation: header, WhatsApp window and messages with loading of older ones.
  - **Commits:**
    1. `feat(admin): conversation messages data`
    1. `feat(admin): conversation panel with message history`
    1. `docs: reading a conversation in the admin`
    1. `fix(admin): keep the reading place when older messages load`
- **Then:** `feature/admin-conversation-open` — `feat(admin): open a conversation from the list`
  - Pressing a row shows the conversation next to the list.
  - **Commits:**
    1. `feat(admin): open a conversation from the list`
    1. `docs: opening a conversation in the admin`
    1. `fix(admin): show the picked conversation in a narrow window`
- **Then:** `feature/admin-conversation-mode` — `feat(admin): choose who answers a conversation`
  - The switch between the bot and the master in the conversation header.
  - **Commits:**
    1. `feat(admin): change who answers a conversation`
    1. `feat(admin): choose who answers a conversation`
    1. `docs: choosing who answers in the admin`
    1. `fix(admin): do not bring back an outdated switching error`
- **Then:** `feature/admin-conversation-reply` — `feat(admin): reply to a client`
  - The reply field in the conversation, with the 24-hour window, honest send results and no accidental repeats.
  - **Commits:**
    1. `feat(admin): reply request and repeat rules`
    1. `feat(admin): reply hook without accidental repeats`
    1. `feat(admin): reply to a client`
    1. `docs: replying to a client in the admin`
    1. `fix(admin): never resend a delivered reply silently`
    1. `fix(admin): keep the send lock and focus while replying`
- **Then:** `feature/admin-conversation-client` — `feat(admin): client's appointments in a conversation`
  - The client's appointments in the conversation, the waiting count in the menu and the «Перезвоню» quick text.
  - **Commits:**
    1. `feat(admin): call back reply`
    1. `feat(admin): client's appointments in a conversation`
    1. `feat(admin): waiting count in the menu`
    1. `docs: the client's appointments in a conversation`
    1. `fix(admin): keep the reply button reachable in a low window`
- **Then:** `feature/api-conversation-by-client` — `feat(api): find a conversation by client`
  - `GET /conversations` can be filtered by client.
- **Then:** `feature/admin-client-conversation` — `feat(admin): open a conversation from the client card`
  - A button in the client card opens the client's conversation; depends on `feature/api-conversation-by-client`.
- **Then:** `feature/api-webhook-log` — `feat(api): webhook delivery log`
  - Deliveries with their status and duration, without message contents; admin only.
  - **Commits:**
    1. `feat(messaging): read model of the webhook log`
    1. `feat(api): webhook delivery log`
    1. `docs: webhook delivery log`
- **Then:** `feature/admin-webhook-log` — `feat(admin): webhook delivery log`
  - The webhook card on the System page: status and delivery log. The webhook status in the menu comes with M5-3.
  - **Commits:**
    1. `feat(admin): webhook log data`
    1. `feat(admin): webhook status card and log table`
    1. `fix(admin): unsigned requests do not mark the webhook as broken`
- **Then:** `feature/admin-system-page` — `feat(admin): system page with the webhook log`
  - The System page shows the webhook card and the delivery log to the administrator.
  - **Commits:**
    1. `feat(admin): system page with the webhook log`
    1. `docs: webhook log in the admin`
    1. `fix(admin): loading more does not cancel a refresh`
- **Then:** `feature/admin-message-templates` — `feat(admin): message templates`
  - Templates in Settings and in a conversation; depends on templates approved by Meta.
- **Then:** `feature/api-delivery-errors` — `feat(api): delivery errors of messages`
  - Delivery statuses from the webhook are saved, and the message history marks messages that were not delivered.
  - **Commits:**
    1. `feat(messaging): store delivery statuses of messages`
    1. `feat(messaging): save delivery statuses from the webhook`
    1. `feat(api): mark messages that were not delivered`
    1. `docs: delivery errors of messages`
- **Then:** `feature/admin-delivery-errors` — `feat(admin): show messages that were not delivered`
  - The mark on such messages in a conversation.
  - **Commits:**
    1. `feat(admin): show messages that were not delivered`
    1. `docs: messages that were not delivered in the admin`

### M2-7 · Notify the client about a booking by the master

- **Branch:** `feature/messaging-appointment-notice`
- **Pull request:** `feat(messaging): notify client about booking by master`
- **Depends on:** M2-3, M1-7
- **Issue:** #94
- The API stores staff's decision whether to notify the client and, when asked, sends one WhatsApp message about the booking or move inside the 24-hour window.
- **Commits:**
  1. `feat(booking): store whether to notify the client`
  1. `feat(bot): remember handled client notices`
  1. `feat(messaging): send a message by client`
  1. `feat(messaging): notify client about booking by master`
  1. `docs: client notices about staff bookings`
- **Then:** `feature/mobile-notify-client` — `feat(mobile): choose whether to notify the client`
  - The checkbox in the app when booking and moving, and honest texts.
  - **Commits:**
    1. `feat(mobile): checkbox to notify the client`
    1. `feat(mobile): choose whether to notify the client when booking`
    1. `feat(mobile): choose whether to notify the client when moving`
    1. `docs: checkbox to notify the client in the app`
    1. `fix(mobile): lock the notify choice only after an unconfirmed booking`
- **Then:** `feature/admin-notify-client` — `feat(admin): choose whether to notify the client`
  - The checkbox in the admin panel when moving.
- **Then:** `feature/messaging-notice-templates` — `feat(messaging): notice templates and delivery status`
  - Template messages outside the window, `GET /clients/{id}/notice` and the result of a notice; depends on templates approved by Meta.
- **Then:** an exact warning and the result of the notice in the app and the admin panel; closes #94.

## M3 · AI assistant <a id="m3"></a>

Free-text understanding, guardrails, evals, AI diagnostics. Ends with release **v0.3**.

### M3-1 · AI client and run log

- **Branch:** `feature/ai-client`
- **Pull request:** `feat(ai): model client configured by environment`
- **Depends on:** M1-2
- **Commits:**
  1. `feat(ai): model settings from the environment`
  1. `feat(ai): http client for the model`
  1. `feat(ai): client bean with timeouts`
  1. `docs: model client and its settings`
- **Then:** `feature/ai-run-log` — `feat(ai): log of model calls`
  - Tokens, cost and latency of every call, timeouts and errors included.

### M3-2 · Booking tools

- **Branch:** `feature/ai-tools`
- **Pull request:** `feat(ai): booking tools`
- **Depends on:** M3-1, M2-4
- **Commits:**
  1. `feat(ai): tool definitions for services, slots and bookings`
  1. `feat(ai): tool execution through domain services`
  1. `test(ai): tools never bypass validation`

### M3-3 · Guardrails and hand-off

- **Branch:** `feature/ai-guardrails`
- **Pull request:** `feat(ai): guardrails and hand-off`
- **Depends on:** M3-2
- **Commits:**
  1. `feat(ai): confirmation before booking`
  1. `feat(ai): escalation for medical questions and complaints`
  1. `feat(ai): reply in the client's language`

### M3-4 · Evals

- **Branch:** `feature/ai-evals`
- **Pull request:** `test(ai): reference conversation evals`
- **Depends on:** M3-3
- **Commits:**
  1. `test(ai): reference conversations dataset`
  1. `test(ai): eval runner and report`
  1. `ci: evals on demand`

### M3-5 · AI + buttons

- **Branch:** `feature/bot-hybrid`
- **Pull request:** `feat(bot): ai replies with button fallback`
- **Depends on:** M3-4
- **Commits:**
  1. `feat(bot): route free text to the assistant`
  1. `feat(bot): keep time selection on buttons`
  1. `feat(bot): global assistant switch`

### M3-6 · Admin: AI diagnostics

- **Branch:** `feature/admin-ai-diagnostics`
- **Pull request:** `feat(admin): ai diagnostics`
- **Depends on:** M3-1, M1-16
- **Commits:**
  1. `feat(admin): runs list with cost and latency`
  1. `feat(admin): run details with tool calls`
  1. `feat(admin): eval results`

## M4 · Notifications & reports <a id="m4"></a>

Push, reminders, morning summary, dashboard and reports. Ends with release **v0.4**.

### M4-1 · Push notifications

- **Branch:** `feature/mobile-push`
- **Pull request:** `feat(mobile): push notifications`
- **Depends on:** M1-21
- **Commits:**
  1. `feat(api): device registration`
  1. `feat(api): push sender`
  1. `feat(api): notify the master about bot bookings`
  1. `feat(mobile): notification permissions and channel`
  1. `feat(mobile): open the right screen from a push`

### M4-2 · Reminders

Split into two pull requests: sending the reminders, and showing them in the conversation.

- **Depends on:** M2-3

**Pull request 1 of 2**

- **Branch:** `feature/bot-reminders`
- **Pull request:** `feat(bot): visit reminders`
- **Commits:**
  1. `feat(bot): store visit reminders`
  1. `feat(bot): approved reminder templates`
  1. `feat(bot): reminder scheduler`
  1. `test(bot): reminders sent once`
  1. `docs: visit reminders`

**Pull request 2 of 2**

- **Branch:** `feature/bot-reminder-history`
- **Pull request:** `feat(bot): show reminders in the conversation`

### M4-3 · Morning summary

- **Branch:** `feature/api-morning-summary`
- **Pull request:** `feat(api): morning summary`
- **Depends on:** M4-1
- **Commits:**
  1. `feat(api): daily summary job`
  1. `feat(mobile): summary notification`

### M4-4 · Admin: dashboard and reports

Split into six pull requests: overview statistics in the API, busy hours and conversation statistics in the API, the overview dashboard, report charts, busy hours and funnel in the admin, and CSV export.

- **Depends on:** M1-2

**Pull request 1 of 6**

- **Branch:** `feature/admin-reports`
- **Pull request:** `feat(api): overview statistics`
- **Commits:**
  1. `refactor(api): share the visit rule`
  1. `feat(api): statistics periods in the master's time zone`
  1. `feat(api): appointment totals and bookings per day`
  1. `feat(api): revenue by service and repeat clients`
  1. `feat(api): overview statistics service`
  1. `feat(api): statistics endpoints`
  1. `docs(api): overview statistics`

**Pull request 2 of 6**

- **Branch:** `feature/api-stats-activity`
- **Pull request:** `feat(api): busy hours and conversation statistics`

**Pull request 3 of 6**

- **Branch:** `feature/admin-dashboard`
- **Pull request:** `feat(admin): dashboard`

**Pull request 4 of 6**

- **Branch:** `feature/admin-report-charts`
- **Pull request:** `feat(admin): reports with charts`
- **Commits:**
  1. `feat(admin): chart data for reports`
  1. `feat(admin): chart theme and report card`
  1. `feat(admin): bookings chart`
  1. `feat(admin): revenue by service and repeat clients`
  1. `feat(admin): report cards on the overview page`
  1. `docs(admin): report charts`

**Pull request 5 of 6**

- **Branch:** `feature/admin-report-activity`
- **Pull request:** `feat(admin): busy hours and funnel`
- **Commits:**
  1. `feat(admin): busy hours and funnel data`
  1. `feat(admin): theme sizes and share bar variants for activity reports`
  1. `feat(admin): busy hours heatmap`
  1. `feat(admin): conversation funnel`
  1. `feat(admin): busy hours and funnel on the overview page`
  1. `docs(admin): busy hours and funnel`

**Pull request 6 of 6**

- **Branch:** `feature/admin-csv-export`
- **Pull request:** `feat(admin): csv export`
- **Commits:**
  1. `feat(admin): csv writer and file download`
  1. `feat(admin): overview csv content`
  1. `feat(admin): csv export on the overview page`
  1. `docs(admin): csv export`

## M5 · Pilot → v1.0 <a id="m5"></a>

Two-week pilot, fixes, monitoring, system health, release. Ends with release **v1.0**.

### M5-1 · Pilot: two weeks 👤

Owner step, no code.
- **Depends on:** M3, M4

### M5-2 · Monitoring and backups

- **Branch:** `feature/infra-monitoring`
- **Pull request:** `feat(infra): monitoring, alerts and backups`
- **Depends on:** M1-20
- **Commits:**
  1. `feat(infra): error tracking`
  1. `feat(infra): webhook and health alerts`
  1. `docs(infra): backup and restore`

### M5-3 · Admin: system health

- **Branch:** `feature/admin-system`
- **Pull request:** `feat(admin): system health`
- **Depends on:** M5-2
- **Commits:**
  1. `feat(admin): health and queues`
  1. `feat(admin): audit log`

### M5-4 · Release v1.0

- **Branch:** `release/v1.0`
- **Pull request:** `chore(release): v1.0`
- **Depends on:** M5-1…M5-3
- **Commits:**
  1. `chore(release): changelog and version bump`
  1. `docs: final documentation`
