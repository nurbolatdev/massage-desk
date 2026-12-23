# Mobile app (master)

Expo SDK 58, Expo Router (`apps/mobile/src/app`), installed as an APK via EAS Build.

| Tab | Purpose | Status |
|---|---|---|
| Today | Next client in large type, call and WhatsApp buttons, day list | Done in M1-11; see [Today](#today) |
| Calendar | Week and month | Week and month views, days off done in M1-14; see [Calendar](#calendar) |
| Chats | Conversations and "I'll answer" take-over | Conversation list, conversation screen, the choice of who answers and replying done in M2-5; templates still to come; see [Chats](#chats) and [Conversation](#conversation) |
| Settings | Days off and vacation; services | Days off done in M1-15; services done in M1-24; see [Days off and vacation](#days-off-and-vacation), [Services](#services) and [Add and edit a service](#add-and-edit-a-service) |

**UX for an elderly user:** text 18–34, touch targets ≥ 56dp, high contrast, verbs on buttons, confirmation for destructive actions, plain wording. Tokens only from `src/theme`.

**Cards:** white cards and rows use `Surface` or `PressableSurface` (`src/components/Surface.tsx`): the `surface` background with the level-1 depth `depth.level1` from `src/theme` (DESIGN.md section 6). Tinted cards, banners and controls stay flat. `src/__tests__/depthGuard.test.ts` fails if a shadow is written anywhere else.

## Today

Done: next client in large type with call and WhatsApp buttons; the rest of the day with free time; empty, bot-off, loading, offline and error states; a warning with «Обновить» when a refresh fails; the «Записать клиента» button and the «Записано» notice with «Отменить» after a booking (M1-13). Breaks between working blocks are shown as «Перерыв до …», and free time is shown only inside the working hours (none while the hours are unknown or on a day without hours) (M1-23).

Done ([M2-5](roadmap.md#m2), part 3): when clients wait for the master's answer, Today shows a banner («2 клиента ждут вашего ответа») and the Chats tab shows the number on a badge. A tap on the banner opens Chats, see [Chats](#chats).

- The banner is shown with the day list or the empty day, while the phone is online, the bot is not switched off and at least one client waits. Offline and with the bot off, their own banners stay and the waiting banner is hidden.
- The badge does not depend on the state of Today: it shows the last known number, also offline and with the bot off.
- While the number is loading, or if it was never loaded because of an error, there is no banner and no badge, and no error text.

Later:

- free time on Today does not subtract partial time off yet

## Calendar

Done (part 1 of M1-14): the week Monday to Sunday with the number of appointments under each day; arrows to move to the previous or next week; tap a day to see its appointments; tap a row to open the appointment card. Free time between appointments is shown for today and future days. Cancelled appointments are hidden and not counted. States are the same as on Today: loading, offline, error, and a warning when a refresh fails. The «Записать клиента» button opens a new appointment.

Done (part 2 of M1-14): the «Неделя / Месяц» switch; the month grid with the number of appointments under each day, loaded in one request; tap a day to see its card («Первая в …, свободно …») and its appointments; tap the card to open that week; arrows move by month. Day cells have a touch area of at least 48 dp from a 360 dp wide screen. While loading, a day is read out without a summary.

Done (part 3 of M1-14): a day fully covered by time off is grey and signed «Выходной» in the week and the month, shows the «Выходной день — бот не предлагает это время» card and a disabled «Выходной — запись закрыта» button. An empty today or future day without time off says «Свободно весь день». The button books for the picked day when it is within the 8 booking days («Записать на пн, 2 ноября», opens `/new-appointment?day=YYYY-MM-DD`); otherwise it opens a new appointment on today. A today or future day with partial time off and no appointments says «Записей нет» / «На этот день записей нет», not «Свободно».

Done (part 4 of M1-14): after a booking made from the calendar the «Записано» notice with «Отменить» is shown there, as on Today (only on the tab that is open). Coming back to the Calendar tab from another tab opens today; returning from an appointment card keeps the picked day, and the week or month view is kept. The loading skeleton shows only the rows.

Done (#79): the calendar reads the working hours of the picked day. Breaks between working blocks are shown as «Перерыв до …», free time is shown only inside the working hours (none while the hours are unknown), and the month card names only real free time. An empty future day still says «Свободно весь день» without a time.

Later:

- marking days off and vacations in the app ([M1-15](roadmap.md#m1-15--days-off-and-vacation))
- partial time off is not drawn yet and free gaps do not subtract it
- weekly days off are not used: the master works every day
- «Свободно весь день» does not use the working hours yet (no start time)

## Chats

Done ([M2-5](roadmap.md#m2)): the list of conversations.

- Clients who wait for the master's answer come first, under «Ждут вашего ответа», as highlighted cards with the name, time and last message. The other conversations follow in one card; the «Остальные чаты» heading is shown only when somebody waits.
- The switch «Все» / «Нужна помощь» filters the list. «Нужна помощь · 2» counts the waiting clients among the loaded conversations.
- The time is the last message in the master's time zone: «09:12» today, «вчера», otherwise a date such as «30 окт.».
- In the other conversations the last message is marked «Бот» or «Вы»; a client's message has no mark. In a waiting card a client's message is quoted. A message without text is shown as «Сообщение без текста».
- A client without a name is shown by phone number, with «+7» in the circle for +7 numbers and an icon for other countries.
- The list loads 50 conversations at a time; «Показать ещё» loads the next ones. In «Нужна помощь» the button appears only while every loaded conversation is waiting. It is disabled offline and while the list is loading.
- States: loading skeleton, no conversations, nobody waiting, offline without saved data, offline with the saved list and a banner, load error with «Обновить», a warning with «Обновить» when a refresh fails, and a message above the button when the next page fails.
- A tap on a row or a waiting card opens the conversation, see [Conversation](#conversation).
- Known gap: the reason why a client waits is not shown.

### Conversation

Done ([M2-5](roadmap.md#m2)): reading one conversation, choosing who answers it and replying as the master. The route is `/chat/<id>`.

- The header has «Назад», the client's name (the phone number if there is no name), the phone, the next appointment («запись вт, 9:00») and the call button. When the 24-hour window is closed, the time of the last message is shown instead of the appointment.
- The switch «Отвечает: Бот / Я» changes who answers, without a confirmation. It is disabled offline, while a change is being sent and while a reply is being sent. If the change fails, the previous value returns with an error message.
- A banner says when the master is the one to answer: «Бот молчит. Отвечаете вы.», or «Бот выключен в настройках. Отвечаете вы.» when the bot is switched off.
- The newest message is at the bottom. Messages are marked «Клиент», «Бот» or «Вы», with day marks («Сегодня», «Вчера», a date). A message without text is shown as «Сообщение без текста».
- The history loads 50 messages at a time; «Показать раньше» above the oldest one loads the previous ones.
- When WhatsApp's 24-hour window is closed, or the server refuses a reply because of it, an explanation that only an approved template can be sent replaces the reply field and the quick replies. The switch stays available.
- States: loading skeleton, no messages, «Чат не найден», offline without saved data, offline with the saved conversation and a banner, load error with «Обновить» (no button when access is denied), a warning with «Обновить» when a refresh fails, and a message above «Показать раньше» when older messages fail to load.
- Known gaps: no templates yet; a text that was not sent is lost when the master leaves the chat (only the text of a typed reply that failed or has an unknown result comes back); the sending state does not survive closing the app; the layout with the keyboard open is not verified on a device; if a new message arrives while older ones are being read, the list moves.

#### Replying

- The panel at the bottom has three quick replies, the field «Сообщение» and the «Отправить» button. The field takes several lines, and Enter starts a new one.
- A quick reply is sent at once and leaves the field as it is. A reply, typed or quick, hands the chat to the master.
- While the bot answers, the field and the button are disabled and the field asks to press «Я»; quick replies stay available. When the bot is switched off in the settings, the field is enabled.
- Offline, the button and the quick replies are disabled and a line says why; the field can still be edited.
- While the switch is changing who answers, the button and the quick replies are disabled. While a reply is being sent, the field, the button and the quick replies are disabled, and the button shows a spinner. The button is also disabled when the field is empty.
- A reply is being sent, is not sent, or has an unknown result. The text of a typed reply that did not go through stays in the field.
  - Not sent: the server refused it. The master can send it again. If the refusal is the closed window, the explanation replaces the field.
  - Unknown: a server error, a lost connection or no answer within 90 seconds. The client may have received the message. If it shows up in the history, it counts as sent, but only when the history was up to date at the moment of the press: loaded at most 10 minutes before, not being reloaded and not marked as outdated.
- The warning about a typed reply with an unknown result stays until a later typed reply is sent or the history has it. A refused repeat adds its own «Сообщение не отправлено» message next to the warning. A later quick reply does not remove the warning either; if that quick reply is refused, a second message names it: «Быстрый ответ не отправлен. Попробуйте ещё раз.», or «Быстрый ответ не отправлен.» when the 24-hour window is closed.
- The app never repeats a reply on its own, also not after the connection returns: the client would get every request that reaches the server. The question «Отправить ещё раз?» is asked:
  - before the next reply, when the result of the last one is unknown;
  - before sending an unconfirmed text again, also after other replies, until the history has it or a later send of the same text succeeds;
  - before any typed reply while an earlier typed one is unconfirmed, even after a refused repeat, since it may be the same text corrected;
  - before sending the text of the master's latest message again.
- The question is dropped when replying becomes impossible: the chat is not found or the 24-hour window is closed.
- While the keyboard is open, the field and the button stay above it, and the quick replies and the banner about who answers are hidden. «Отправить» and the switch close the keyboard.

## Appointment card

Done in M1-12. The next-client card and every row on Today open it. It shows the time, service, client and who booked; call and WhatsApp buttons; the client's note with quick phrases (saved with `PATCH /clients/{id}`); and, for a confirmed appointment, «Перенести», «Отменить» and, once it has started, «Не пришёл». Every action asks for confirmation, and no request is sent before «Да». The status chip is shown only for unusual statuses (cancelled, no-show, done), not for a confirmed one. States: loading, offline, error, «Запись не найдена».

- The card route is `/appointment/<id>` with an optional `?day=YYYY-MM-DD`. With `day` the card takes the appointment from the list of that day (same cache as Today; works offline). Without `day`, or when the appointment is no longer in that day (it was moved), the card loads `GET /appointments/{id}`; an unknown id shows «Запись не найдена» ([#59](https://github.com/nurbolatdev/massage-desk/issues/59)).
- Not shown yet, because the API does not provide it: price, who cancelled and when, visit history, the no-show counter.

## Reschedule

Opened from «Перенести» on the card of a confirmed appointment. The master picks a new day and a free time; the booked length is kept.

- The screen also opens by one id (`/reschedule/<id>`, `day` is optional), like the card.
- The app asks for confirmation first; no request is sent before «Да, перенести».
- Only free times are offered. If the time was taken meanwhile (409), the master sees an alert and the list of times is refreshed.
- Offline, the button is disabled.
- The checkbox «Уведомить клиента» decides whether the client is told in WhatsApp about the move. It is ticked every time the screen opens. The hint under it says «Клиенту придёт сообщение, если он писал в WhatsApp за последние сутки.», or «Клиенту сообщение не придёт.» when it is unticked.
- The confirmation repeats the choice: the first hint when ticked, «Клиенту сообщение не придёт — если нужно, напишите ему сами.» when unticked.
- A message goes, one to two minutes after saving, only to a client who wrote in the last 24 hours.
- Known gap: the app does not show whether the message was delivered.
- Times that overlap the current appointment are offered too: the free-time list is asked without the appointment being moved (`excludeAppointmentId`).

## New appointment

Done in M1-13. Opened from «Записать клиента» on Today. Three steps: pick a client (with search), pick a service, then pick a day and a free time.

- Only free times are offered. A time that is taken cannot be chosen.
- If the time was taken meanwhile (409), the master sees an alert and the list of free times is refreshed.
- Each opened form sends one `Idempotency-Key` with every try, so a retry after a lost connection returns the first booking instead of booking twice or showing a false «taken» alert. The key is kept after errors and a new one is made when the form is opened again.
- If an earlier try from the same form was already saved and the time, service or client was then changed, the master sees «Похоже, запись уже сохранилась, когда пропадал интернет. Закройте это окно и проверьте расписание.»; the schedule is refreshed.
- Offline, a banner explains that booking needs the internet, and the button is disabled.
- The checkbox «Уведомить клиента» decides whether the client is told in WhatsApp about the booking. It is ticked every time the form opens. The hint under it says «Клиенту придёт сообщение, если он писал в WhatsApp за последние сутки.», or «Клиенту сообщение не придёт.» when it is unticked; the «Записано» notice ends with a shorter form: «Сообщение придёт, если клиент писал за сутки.», or «Клиенту сообщение не придёт.».
- A message goes, one to two minutes after saving, only to a client who wrote in the last 24 hours.
- When the booking request was sent but its answer is unknown (lost connection or server error), the checkbox is locked, because the first try may already have been saved with its choice: «Выбор уже отправлен. Чтобы изменить его, закройте это окно и проверьте расписание.»
- Known gap: the app does not show whether the message was delivered.

## Days off and vacation

Done in M1-15. Opened from the row «Выходные и отпуск» in Settings. The row shows the nearest period (for example «Отпуск · 15 – 22 декабря и ещё 2») or «Отпуск не задан».

- The list «Выходные и отпуск» shows current and future days off, vacations and part-day time off, ordered by start. It covers everything that can be stored (two years ahead).
- «Добавить даты» opens the picker: the master taps one day (a day off) or a first and a last day (a vacation) on a month grid and presses «Сохранить». After saving the master returns to the list.
- A vacation is up to 365 days, from today up to two years ahead. Past days cannot be picked.
- The grid shows the number of appointments per day, so busy days are visible before closing them.
- The time off is stored from local midnight of the first day to the next local midnight after the last day, in the master's time zone. Free times for those days disappear from the bot and from booking.
- If confirmed appointments fall inside, the master sees who and when and must confirm. The appointments are kept: the master moves or cancels them. Nothing is closed without the confirmation.
- Removal asks for confirmation, removes the whole period and reopens the time for the bot and booking.
- Offline, the list is shown from the saved copy; saving and removal are disabled and a banner explains why.
- Known gaps: no weekly days off (they belong to working hours), part-day time off is not drawn in the calendar, no warning under a stored period that still has appointments.

## Services

Opened from the row «Услуги и цены» in Settings. The second line of the row counts the active services («3 услуги включены»); it says «Все услуги скрыты» when every service is hidden and «Услуг пока нет» when there are none, and it is absent while the data is not available.

- The list shows every service in the server order (the order the bot uses), with its length and price, for example «60 мин · 8 000 ₸». Hidden services stay in place, are dimmed and signed «Скрыта — бот не предлагает».
- «Добавить услугу» and a tap on a row open the service screen, see "Add and edit a service" below.
- States: loading skeleton, empty list, offline without saved data, offline with the saved list and a banner, load error with «Обновить», and a warning with «Обновить» when a refresh fails.
- Known gap: there is no switch in the list rows; a service is hidden or shown on its own screen.

### Add and edit a service

- Opened from the services list: a new service or an existing one.
- Fields: name, duration chips (30 / 45 / 60 / 90 / 120; a stored non-standard duration such as 75 is kept as its own chip) and price in tenge.
- The switch "Бот предлагает эту услугу" hides the service from the bot or restores it; nothing is deleted. A new service is always offered, so the switch exists only when editing.
- An unchanged form saves nothing. Back discards the changes.
- Offline, saving is disabled and a line explains why; without a saved list the screen waits for the connection.
- Known gap: no "what to tell the client" text, the API has no such field.

## Data

- Setup: set `EXPO_PUBLIC_API_URL` in `apps/mobile/.env` (see `.env.example`). On a phone use the computer's LAN address, not `localhost`. For the APK the URL comes from the build environment, see [Build and install](#build-and-install).
- The app reads the schedule through the API with a client built from the generated OpenAPI types. A `401` answer signs the master out on this device.
- The day is the master's day: it is computed in the time zone from the settings.
- The last loaded data is kept on the device for 7 days and cleared at sign-out.
- Offline, the app shows the saved schedule with a banner; edits are blocked.
- Live updates: a change in `appointments` makes the app reload the list from the API; a change in `conversations` or `messages` makes it reload the chat list, the open conversation and the number of waiting clients. Known limit: switching the bot on or off in the admin panel is not a live update, so the number reflects it only at the next data refresh.

## Sign-in

The master signs in with email and password. There is no registration: staff accounts are created as described in [API authentication](api.md#authentication).

Setup: copy `apps/mobile/.env.example` to `apps/mobile/.env` and fill `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY`. Both values are public client values; the real `.env` is never committed.

The session lives in the device's secure storage. It is split into parts because of the per-value size limit, and it refreshes while the app is open. Without a session only the sign-in screen is reachable. Sign-out is in Settings and asks for confirmation.

## Notifications

Done in M4-1 (parts 4–5). On Android the app creates the channel «Записи» (`appointments`, high importance, default sound). After sign-in it asks for the notification permission (Android shows the system dialog at most twice), registers this phone with `POST /devices` at every app start while signed in, and keeps only the returned device id (`push.deviceId`) in secure storage — the push token itself is never stored or logged.

- Sign-out removes the device with `DELETE /devices/{id}` best-effort: it waits up to 3 s and ignores errors, so it never blocks or fails sign-out; the stored id is cleared first. If a registration is still running when the wait ends, the device is removed as soon as it finishes, using the access token taken before sign-out.
- Emulators, Expo Go, a refused permission, or a build without Firebase configuration stay silent and simply receive no notifications.
- Notifications are also shown as a banner with sound while the app is open (no badge).
- Tapping a booking, cancellation or reschedule notification opens the appointment card, both when the app is running and when the tap starts it.
- A tap made before sign-in opens the card right after sign-in.
- A notification with `data.type = "daily_summary"` (morning summary, M4-3) opens «Сегодня».
- Any other notification (no valid `appointmentId` and not `daily_summary`) just opens the app.
- The «Позвонить» button on a new-booking notification is not available yet — the card has the call button.

## Build and install

### Build profiles

Configured in `apps/mobile/eas.json`:

- `production` — APK for the master's phone, update channel `production`.
- `preview` — `extends: "production"`, APK for a test phone, update channel `preview`.

Both profiles use internal distribution (`distribution: "internal"`) and build a signed APK (`android.buildType: "apk"`), without Google Play. `cli.appVersionSource: "remote"` and `autoIncrement: true` increment the Android build number on EAS for every build, so a new APK installs over the old one and keeps the master's session. EAS creates and stores the Android signing key on the first build — never reset it, otherwise a new APK will not install over the existing one and the master would have to uninstall and sign in again.

### Environment variables

| Variable | Value |
|---|---|
| `EXPO_PUBLIC_API_URL` | `https://<service>.onrender.com` (see [deploy.md](deploy.md)); HTTPS only — a release build blocks plain `http` |
| `EXPO_PUBLIC_SUPABASE_URL` | `https://<project-ref>.supabase.co`, the production Supabase project |
| `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Publishable key of the production Supabase project |
| `GOOGLE_SERVICES_JSON` | EAS file variable (`--type file --visibility secret`) with the Firebase `google-services.json` for `com.nurbolatdev.massagedesk`; read by `apps/mobile/app.config.ts` during EAS Build, never committed (git-ignored) |

Set the values in EAS environment variables for both `production` and `preview` (never commit real values or put them in `eas.json`):

```bash
eas env:create --environment production --name EXPO_PUBLIC_API_URL --value https://<service>.onrender.com --visibility plaintext
eas env:create --environment production --name EXPO_PUBLIC_SUPABASE_URL --value https://<project-ref>.supabase.co --visibility plaintext
eas env:create --environment production --name EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY --value <publishable-key> --visibility sensitive
```

Repeat with `--environment preview`. Use `--visibility plaintext` for URLs and `--visibility sensitive` for the publishable key — never `secret`, because `secret` variables cannot be read locally during `eas update`, and all `EXPO_PUBLIC_*` values are public client values compiled into the APK anyway. Without these three variables the app throws an error on start.

For push notifications, upload the downloaded Firebase `google-services.json` as an EAS file variable for both `production` and `preview` (never commit `google-services.json`; `app.config.ts` sets `android.googleServicesFile` only when `GOOGLE_SERVICES_JSON` is present, so local runs and `eas update` work without it):

```bash
cd apps/mobile
eas env:create --environment production --name GOOGLE_SERVICES_JSON --type file --visibility secret
eas env:create --environment preview --name GOOGLE_SERVICES_JSON --type file --visibility secret
```

Then upload the Firebase service account private key for FCM V1 (`Firebase Console → Project settings → Service accounts → Generate new private key`) with `eas credentials -p android` → Google Service Account → Push Notifications (FCM V1). Never store the key in the repository.

### First build (once)

1. Install the EAS CLI (`npm i -g eas-cli`) and run `eas login`.
2. In `apps/mobile`, run `eas init` and `eas update:configure` (this writes `extra.eas.projectId` and `updates.url` into `apps/mobile/app.json` — commit the change).
3. Create the three `EXPO_PUBLIC_*` EAS environment variables above for `preview` and `production`.
4. In Firebase Console, create a project, add an Android app with package `com.nurbolatdev.massagedesk`, download `google-services.json`, create the `GOOGLE_SERVICES_JSON` file variable for `preview` and `production`, and upload the FCM V1 service account key via `eas credentials -p android` (see [Environment variables](#environment-variables)).
5. Run `eas build -p android --profile preview` in `apps/mobile` and verify the APK on a test phone.
6. Run `eas build -p android --profile production` and install it on the master's phone.

### Install on a phone

Open the build link on the phone, download the APK, allow installing apps from that browser when Android asks (once), install, open the app, and sign in. Check that the app icon and splash screen match the brand assets. Subsequent APK builds install the same way, directly over the old app without uninstalling.

### Updates without reinstalling

For JS-only changes (run from `apps/mobile`):

```bash
eas update -p android --channel preview --environment preview
# check on the test phone, then:
eas update -p android --channel production --environment production
```

The app downloads updates in the background (`updates.checkAutomatically: "ON_LOAD"`, `fallbackToCacheTimeout: 0`) and applies them on the next start. The app is Android-only, so updates are published with `-p android`. Always pass `--environment`: without it, a local `.env` with a LAN address could be bundled and sent to the master's phone.

For native changes (adding a package with native code, changing `app.json` plugins, icon, splash, Android settings, or upgrading the Expo SDK), bump `version` in `apps/mobile/app.json` (`runtimeVersion` uses policy `appVersion`) and build a new APK — an OTA update never reaches an app with a different runtime version. Version `1.2.0` added native notification modules (`expo-notifications`, `expo-device`), so phones on `1.1.0` must install the new APK.

To roll back a bad update, find the previous update group with `eas update:list` and republish it:

```bash
eas update:republish --group <group-id> --destination-channel production
```

### Known gaps

- No in-app version or update indicator yet.
- On the free Render plan the first API request after idle takes about a minute.

## Tests

`npm test --workspace apps/mobile` (jest-expo). Component and hook tests use React Native Testing Library (v14: `render`, `renderHook` and `act` are asynchronous, so `await` them). Screen tests live in `src/__tests__/`, not in `src/app/`, because Expo Router treats every file there as a route.
