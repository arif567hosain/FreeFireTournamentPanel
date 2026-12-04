# AI Assistant Context: Free Fire Tournament Panel

Read this file first. It explains how the three parts of this project connect, so you can work on any one of them without breaking the others.

## What this project is

A Free Fire tournament platform with three parts in one repo:

```
freefire-tournament-panel/
├── player-app/        # Flutter app for players          → PLAYER_APP_PLAN.md
├── host-app/          # Flutter app for organizers       → HOST_APP_PLAN.md
├── server/            # Node.js + MongoDB web server     → SERVER_PLAN.md
└── CLAUDE.md          # this file
```

Not affiliated with Garena or Free Fire.

## Architecture

```
┌──────────────┐   REST + Socket.IO    ┌──────────────┐   REST + Socket.IO   ┌─────────────┐
│  Player App  │ ◄───────────────────► │              │ ◄──────────────────► │  Host App   │
│  (players)   │   push (FCM) ◄──────  │    Server    │  ──────► push (FCM)  │ (organizers)│
└──────────────┘                       │  + MongoDB   │                      └─────────────┘
                                       └──────────────┘
```

- The apps **never talk to each other**. Everything goes through the server.
- The server is the **single source of truth** for data, rules, and permissions.
- REST is for reading and writing data. Socket.IO and push notifications only say "something changed"; the app then fetches fresh data over REST.

## Source of truth rules

1. **`SERVER_PLAN.md` owns the API contract**: endpoints, field names, enum strings, error codes, event names. If the apps and the server plan disagree, the server plan wins.
2. **Change the contract in `SERVER_PLAN.md` first**, then update the server, then both apps. Never add an endpoint or field in an app without adding it to the server plan.
3. **Keep models in sync.** `User`, `Tournament`, `Registration`, `Result`, and `Notification` have the same field names in all three parts.
4. If a change affects more than one part, say so and list which files in which parts need updating.

## Shared vocabulary (exact strings, do not rename)

- **Roles:** `player`, `host`, `admin`
- **Tournament status:** `draft` → `upcoming` → `registration_closed` → `live` → `completed`, or `cancelled`
- **Registration status:** `pending`, `approved`, `rejected`, `cancelled`
- **Mode:** `solo`, `duo`, `squad`
- **Room visibility:** a tournament's `room` (`roomId`, `password`, `visibleFrom`) is hidden from players until `visibleFrom`, default 15 minutes before `startTime`.

## How a tournament moves through the system

| Step | Who | Action | Server call | Event / push that follows |
|---|---|---|---|---|
| 1 | Host | Creates tournament (`draft`) | `POST /host/tournaments` | none |
| 2 | Host | Publishes (`upcoming`) | `POST /host/tournaments/:id/publish` | Appears in players' `GET /tournaments` |
| 3 | Player | Joins (`pending`) | `POST /tournaments/:id/join` | `registration:created` to host, push to host, `tournament:updated` |
| 4 | Host | Approves or rejects | `POST /host/tournaments/:id/registrations/:regId/approve` or `/reject` | `registration:updated` to player, push to player |
| 5 | Host | Sets room details | `PUT /host/tournaments/:id/room` | none yet |
| 6 | Server | `visibleFrom` reached | scheduled job | `room:published` and push to approved players |
| 7 | Player | Opens room details | `GET /tournaments/:id/room` | none |
| 8 | Host | Starts the match (`live`) | `POST /host/tournaments/:id/start` | `tournament:updated` |
| 9 | Host | Submits results (`completed`) | `POST /host/tournaments/:id/results` | `result:published`, push to players |
| 10 | Player | Views leaderboard | `GET /tournaments/:id/results` | none |

Host can cancel at any point before `completed` (`POST /host/tournaments/:id/cancel`), which notifies registered players.

## Feature connection map

| Feature | Player App screen | Host App screen | Server endpoint(s) | Real-time |
|---|---|---|---|---|
| Register / login | Login / Register | Login / Register | `/auth/register`, `/auth/login`, `/auth/refresh` | none |
| Browse tournaments | Home | Dashboard (own only) | `GET /tournaments`, `GET /host/tournaments` | `tournament:updated` |
| Create / edit tournament | none | Create / Edit | `POST/PUT /host/tournaments` | none |
| Join tournament | Details → Join | none | `POST /tournaments/:id/join` | `registration:created` |
| Review players | none | Registrations | `GET/POST /host/.../registrations...` | `registration:updated` |
| Room ID and password | Match Room | Room Setup | `PUT /host/.../room`, `GET /tournaments/:id/room` | `room:published` |
| Results | Leaderboard | Enter Results | `POST /host/.../results`, `GET /tournaments/:id/results` | `result:published` |
| Notifications | Notifications | Notifications | `GET /notifications`, `POST /auth/fcm-token` | FCM push |

## Server rules the apps depend on

- Room credentials go only to the owning host, or to an `approved` player after `visibleFrom`. Otherwise `room` is `null` or the room endpoint returns 403. The player app must not try to work around this, and must never use the phone's clock to decide.
- Slot counting is atomic. A join can fail with `SLOTS_FULL` even if the app showed a free slot; handle it gracefully.
- Joining twice returns the existing registration (idempotent).
- Hosts can only access their own tournaments (403 otherwise).
- Results can be submitted once only.
- API base path is `/api/v1`. Responses use `{ success, data }` or `{ success: false, error: { code, message } }`. Timestamps are ISO 8601 UTC.

## Tech stack (assumed, update here if it changes)

| Part | Stack |
|---|---|
| Player App | Flutter, Riverpod, Dio, socket_io_client, firebase_messaging |
| Host App | Flutter, Riverpod, Dio, socket_io_client, firebase_messaging |
| Server | Node.js, Express, MongoDB (Mongoose), JWT, Socket.IO, FCM, Zod |

## Instructions for the AI assistant

- **Before editing anything,** read this file and the plan file for the part you are working on. For anything touching the API, read `SERVER_PLAN.md` too.
- **Do not rename** roles, statuses, endpoints, events, or fields without updating all parts and this file.
- **Do not invent** endpoints or fields. Propose the addition in `SERVER_PLAN.md` first.
- **Never expose** room credentials, password hashes, or other users' phone/email to the wrong role.
- **Keep apps thin.** Business rules (slots, room visibility, permissions, result rules) live on the server; the apps only reflect them.
- **Mock first, then real.** The apps can run against mock data until the server is ready, but mocks must match the contract exactly.
- When you finish a change, say which of the three parts were touched and whether the other parts need follow-up changes.
- Keep this file updated when the architecture or contract changes.

## Build order (whole project)

1. Server: setup, auth, tournament CRUD, join flow, room rule
2. Host App: auth, create/publish, registrations, room, results
3. Player App: auth, browse, join, room, leaderboard
4. Socket.IO events and push notifications across all three
5. End-to-end test of the full tournament flow above
6. Deploy the server, then release the apps

## Open decisions

- **Payments / entry fees:** none in v1. Real-money contests have legal restrictions in parts of India, so check before adding. Keep `entryFee` informational (or 0) for now.
- **Login method:** email/password (assumed) or phone OTP.
- **Server hosting:** Render, Railway, or a VPS.
- **Admin dashboard (web):** planned for later, not part of v1.
