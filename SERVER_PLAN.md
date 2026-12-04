# Server Plan (`server/`)

The server is the **single source of truth**. Both apps talk only to it. The API contract defined here wins over anything written in the app plans.

## Stack (assumed, change if needed)

- Node.js 18+, Express
- MongoDB with Mongoose
- JWT auth (access + refresh tokens), bcrypt for passwords
- Socket.IO for real-time updates
- Firebase Cloud Messaging (FCM) for push notifications
- Zod for request validation

## Roles

| Role | Who | Can do |
|---|---|---|
| `player` | Player App users | Browse, join, view own room details, view results |
| `host` | Host App users | Create and manage **their own** tournaments only |
| `admin` | You (later, web dashboard) | Approve hosts, ban users, see everything |

Every protected route checks the JWT role. Host routes also check **ownership** (`tournament.hostId === req.user.id`).

## Data models

**User**: `_id, role, name, phone, email, passwordHash, ffUid, ffName, avatarUrl, fcmTokens[], isBanned, createdAt`
(`ffUid` is required for players and unique.)

**Tournament**: `_id, hostId, title, mode (solo|duo|squad), map, entryFee, prizePool, prizeBreakdown[{rank, amount}], maxSlots, filledSlots, rules, startTime, registrationClosesAt, status, room {roomId, password, visibleFrom}, createdAt`

**Registration**: `_id, tournamentId, playerId, teamName?, status, createdAt`
(unique index on `tournamentId + playerId`)

**Result**: `_id, tournamentId, playerId, rank, kills, prize, createdAt`

**Notification**: `_id, userId, type, title, body, data, readAt, createdAt`

## Status enums (shared, exact strings)

- **Tournament.status:** `draft` → `upcoming` → `registration_closed` → `live` → `completed` (or `cancelled` at any point before completed)
- **Registration.status:** `pending` → `approved` | `rejected` | `cancelled`
- **Mode:** `solo`, `duo`, `squad`

## Core business rules

1. **Room credentials are protected.** `room.roomId` and `room.password` are returned only to (a) the owning host, or (b) a player whose registration is `approved`, and only when `now >= room.visibleFrom` (default 15 minutes before `startTime`). Everyone else gets `room: null`.
2. **Slot counting is atomic.** Joining uses a single conditional update (`filledSlots < maxSlots`) so two players cannot take the last slot.
3. **Joining is idempotent.** A second join request returns the existing registration, not an error or a duplicate.
4. **Only `upcoming` tournaments accept joins**, and only before `registrationClosesAt`.
5. **Results can only be published once**, and only for `live` or `completed` tournaments. Publishing sets status to `completed`.
6. **Hosts cannot touch other hosts' tournaments.** Return 403.

## API conventions

- Base path: `/api/v1`
- Auth header: `Authorization: Bearer <accessToken>`
- Success: `{ "success": true, "data": ... }`
- Error: `{ "success": false, "error": { "code": "SLOTS_FULL", "message": "..." } }`
- Pagination: `?page=1&limit=20`, response includes `meta: { page, limit, total }`
- Timestamps: ISO 8601 UTC strings. Apps convert to local time.

## Endpoints

### Auth (public)
| Method | Path | Notes |
|---|---|---|
| POST | `/auth/register` | Body includes `role` (`player` or `host`), plus `ffUid` for players |
| POST | `/auth/login` | Returns `accessToken`, `refreshToken`, `user` |
| POST | `/auth/refresh` | Exchange refresh token |
| POST | `/auth/fcm-token` | Save device push token (auth required) |

### Shared (auth required)
| Method | Path | Notes |
|---|---|---|
| GET | `/me` | Current user |
| PUT | `/me` | Update profile |
| GET | `/notifications` | Current user's notifications |
| POST | `/notifications/:id/read` | Mark read |

### Player routes
| Method | Path | Notes |
|---|---|---|
| GET | `/tournaments` | Filters: `status`, `mode`, `page`. Excludes `draft` |
| GET | `/tournaments/:id` | Details; `room` is null unless allowed (rule 1) |
| POST | `/tournaments/:id/join` | Creates `pending` registration |
| DELETE | `/tournaments/:id/join` | Cancel own registration (before registration closes) |
| GET | `/me/matches` | Player's registrations with tournament info |
| GET | `/tournaments/:id/room` | Room credentials, 403 if not allowed yet |
| GET | `/tournaments/:id/results` | Leaderboard |

### Host routes (role `host`, prefix `/host`)
| Method | Path | Notes |
|---|---|---|
| POST | `/host/tournaments` | Create (starts as `draft`) |
| GET | `/host/tournaments` | Host's own tournaments |
| GET | `/host/tournaments/:id` | Detail incl. room |
| PUT | `/host/tournaments/:id` | Edit (limited once live) |
| POST | `/host/tournaments/:id/publish` | `draft` → `upcoming` |
| POST | `/host/tournaments/:id/cancel` | Cancel and notify players |
| GET | `/host/tournaments/:id/registrations` | Filter by `status` |
| POST | `/host/tournaments/:id/registrations/:regId/approve` | |
| POST | `/host/tournaments/:id/registrations/:regId/reject` | |
| PUT | `/host/tournaments/:id/room` | Set `roomId`, `password`, optional `visibleFrom` |
| POST | `/host/tournaments/:id/start` | Set status `live` |
| POST | `/host/tournaments/:id/results` | Body: array of `{playerId, rank, kills, prize}` |

## Real-time events (Socket.IO)

Clients connect with the JWT. The server puts each socket in room `user:{userId}`, and clients can join `tournament:{id}` to follow one tournament.

| Event | Sent to | When | Payload |
|---|---|---|---|
| `tournament:updated` | `tournament:{id}` | Any change to slots, status, schedule | `{ tournamentId, status, filledSlots, startTime }` |
| `registration:updated` | `user:{playerId}` and host | Approve, reject, cancel | `{ tournamentId, registrationId, status }` |
| `registration:created` | `user:{hostId}` | A player joins | `{ tournamentId, registrationId, playerId }` |
| `room:published` | `user:{playerId}` for approved players | Room set and visible | `{ tournamentId }` (no credentials; clients re-fetch) |
| `result:published` | `tournament:{id}` | Results saved | `{ tournamentId }` |

Credentials are never sent over events. Events only say something changed; clients call the REST endpoint to get the data.

## Push notifications (FCM)

Sent to the player (or host) for: registration approved/rejected, room details available, tournament starting in 15 minutes, results published, tournament cancelled. Host gets: new registration, slots full.

## Scheduled jobs

- Every minute: move `upcoming` → `registration_closed` when `registrationClosesAt` passes
- Every minute: send "starting soon" and `room:published` notifications when `visibleFrom` is reached

## Folder structure

```
server/
├── src/
│   ├── config/        # env, db, firebase
│   ├── models/
│   ├── routes/        # auth, player, host, shared
│   ├── controllers/
│   ├── middleware/    # auth, role, ownership, validate, error
│   ├── services/      # tournament, registration, notification, socket
│   ├── jobs/          # scheduled tasks
│   ├── utils/
│   └── app.js / server.js
├── .env.example
└── package.json
```

## Security checklist

- Hash passwords with bcrypt; never log them
- Rate-limit `/auth/*` and `/join`
- Validate every body with Zod
- Never return `passwordHash` or other users' phone/email
- Ownership checks on every host route
- Helmet, CORS limited to known origins
- Room credentials stored but only returned per rule 1

## Build order

1. Project setup, env, MongoDB connection, error handling
2. Auth (register, login, refresh) and role middleware
3. Tournament model and host CRUD
4. Player tournament listing and details
5. Join flow and registrations (atomic slots)
6. Host approve/reject and room publishing, with the room visibility rule
7. Results publishing and leaderboard
8. Socket.IO events
9. FCM push and scheduled jobs
10. Tests for the business rules, then deploy

## Open decisions

- **Payments:** none in v1. Real-money contests have legal restrictions in parts of India, so check before adding entry fees or wallets. Until then, keep `entryFee` as informational or set it to 0.
- **Login:** email/password (assumed) or phone OTP.
- **Hosting:** Render, Railway, or a VPS.
