# Player App Plan (`player-app/`)

For players: find a tournament, join it, get the room details, see results.
Talks only to the server. API contract lives in `SERVER_PLAN.md`.

## Stack (assumed)

- Flutter (Android first)
- State management: Riverpod
- HTTP: Dio with an auth interceptor (adds the token, refreshes on 401)
- Real-time: `socket_io_client`
- Push: `firebase_messaging`
- Secure storage: `flutter_secure_storage` for tokens

## MVP scope (v1)

Sign up, browse tournaments, join, see room ID and password, see results. No payments, no teams in v1.

## Screens

| Screen | Purpose | Server calls |
|---|---|---|
| Splash | Check saved session | `POST /auth/refresh` |
| Login / Register | Account with `ffUid` and `ffName` | `POST /auth/register`, `POST /auth/login` |
| Home | Upcoming and live tournaments, filters by mode | `GET /tournaments` |
| Tournament Details | Fee, prize, slots, rules, schedule, Join button | `GET /tournaments/:id` |
| Join Confirmation | Confirm and submit | `POST /tournaments/:id/join` |
| My Matches | Joined tournaments with registration status | `GET /me/matches` |
| Match Room | Room ID and password (copy buttons) | `GET /tournaments/:id/room` |
| Leaderboard | Rank, kills, prize | `GET /tournaments/:id/results` |
| Profile | Stats, history, edit details | `GET/PUT /me` |
| Notifications | Inbox | `GET /notifications`, `POST /notifications/:id/read` |

## Main flow

Register → Home → Tournament Details → Join (status `pending`) → host approves (status `approved`) → room becomes visible 15 min before start → play → leaderboard.

## UI states to handle

Registration status on a tournament card and detail screen:

| Registration | Tournament | What the player sees |
|---|---|---|
| none | `upcoming`, slots left | **Join** button |
| none | `upcoming`, full | "Slots full" (disabled) |
| none | `registration_closed` / `live` | "Registration closed" |
| `pending` | any | "Waiting for host approval" and **Cancel** |
| `approved` | before room visible | "Room details will appear at HH:MM" with countdown |
| `approved` | room visible | Room ID and password with copy buttons |
| `rejected` | any | "Rejected by host" |
| any | `cancelled` | "Tournament cancelled" |
| `approved` | `completed` | **View results** |

The countdown uses the server's `visibleFrom` and the server timestamp, so a wrong phone clock does not reveal or hide the room incorrectly. The server remains the authority: if `GET .../room` returns 403, show the countdown.

## Real-time and push

On opening a tournament, the app joins socket room `tournament:{id}` and listens to the events below. It is always connected to its own `user:{id}` room.

| Event | App reaction |
|---|---|
| `tournament:updated` | Refresh slots and status on Home and Details |
| `registration:updated` | Refresh My Matches; show a snackbar |
| `room:published` | Re-fetch `GET /tournaments/:id/room` and show the room |
| `result:published` | Re-fetch results; show the leaderboard |

Push notifications carry `data: { type, tournamentId }`. Tapping one opens the matching screen. After login the app sends its FCM token to `POST /auth/fcm-token`.

If the socket drops, fall back to pull-to-refresh and re-fetch on screen focus.

## Models (mirror the server exactly)

`User`, `Tournament`, `Registration`, `RoomInfo`, `ResultEntry`, `AppNotification`. Field names and enum strings must match `SERVER_PLAN.md`. Parse enums with a safe fallback so an unknown future status does not crash the app.

## Folder structure

```
player-app/lib/
├── core/          # theme, constants, dio client, socket client, router
├── models/
├── services/      # auth_service, tournament_service, notification_service
├── providers/     # Riverpod providers
├── screens/
│   ├── auth/
│   ├── home/
│   ├── tournament/
│   ├── matches/
│   ├── results/
│   ├── profile/
│   └── notifications/
└── widgets/       # tournament_card, status_chip, countdown, etc.
```

## Build order

1. Flutter project, theme, router, Dio client with mock mode
2. Auth screens and secure session storage
3. Home and Tournament Details (mock data first)
4. Join flow and My Matches
5. Match Room screen with countdown rules
6. Leaderboard and Profile
7. Socket events and push notifications
8. Switch from mock to the real server, test end to end with the Host App

## Rules for whoever builds this

- Never store or log room passwords locally beyond the screen's lifetime.
- Never trust the client clock for room visibility; the server decides.
- Do not invent endpoints. If something is missing, add it to `SERVER_PLAN.md` first.
- Show the exact error `message` from the server for known error codes.
