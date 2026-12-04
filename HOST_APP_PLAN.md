# Host App Plan (`host-app/`)

For tournament organizers: create tournaments, approve players, publish room details, enter results.
Talks only to the server. API contract lives in `SERVER_PLAN.md`.

## Stack (assumed)

Same as the Player App so code can be shared: Flutter, Riverpod, Dio, `socket_io_client`, `firebase_messaging`, `flutter_secure_storage`.
Consider a shared Dart package (`shared/`) for models and the API client once both apps work.

## Access

Registers and logs in with `role: "host"`. A host only ever sees and edits **their own** tournaments; the server enforces this, and the app never shows other hosts' data.

## MVP scope (v1)

Create and publish a tournament, approve or reject players, set room details, start the match, enter results. No payouts or analytics in v1.

## Screens

| Screen | Purpose | Server calls |
|---|---|---|
| Splash | Check saved session | `POST /auth/refresh` |
| Login / Register | Host account | `POST /auth/register` (role host), `POST /auth/login` |
| Dashboard | My tournaments grouped by status, quick counts | `GET /host/tournaments` |
| Create / Edit Tournament | Title, mode, map, slots, fee, prize breakdown, rules, start time, registration close time | `POST /host/tournaments`, `PUT /host/tournaments/:id` |
| Tournament Manage | Status, slots filled, action buttons | `GET /host/tournaments/:id` |
| Registrations | List with Pending / Approved / Rejected tabs, approve and reject | `GET .../registrations`, `POST .../approve`, `POST .../reject` |
| Room Setup | Enter Room ID, password, "visible from" time | `PUT /host/tournaments/:id/room` |
| Start Match | Confirm and go live | `POST /host/tournaments/:id/start` |
| Enter Results | Rank, kills, prize per approved player | `POST /host/tournaments/:id/results` |
| Notifications | Inbox | `GET /notifications` |
| Profile | Host details | `GET/PUT /me` |

## Main flow

Create tournament (`draft`) → Publish (`upcoming`, now visible to players) → players join → review registrations (approve/reject) → set room details → Start (`live`) → play → enter results (`completed`).

## Action availability by status

| Tournament status | Host can |
|---|---|
| `draft` | Edit everything, Publish, delete |
| `upcoming` | Edit limited fields, approve/reject, set room, Cancel |
| `registration_closed` | Approve/reject remaining, set room, Start, Cancel |
| `live` | Enter results |
| `completed` | View only |
| `cancelled` | View only |

Buttons not allowed for the current status must be hidden or disabled. The server still validates every action and returns an error code if the app gets it wrong.

## Important behaviours

- **Approving a player** changes the registration to `approved`, which makes the player eligible to see the room.
- **Room details** are saved by the host and the server hides them from players until `visibleFrom` (default 15 minutes before start). The host can see them at any time.
- **Cancel** asks for confirmation and warns that all registered players will be notified.
- **Results** can be submitted once. Show a final confirmation screen, since it cannot be edited afterwards. Only `approved` players appear in the results form. Validate that ranks are unique and prizes do not exceed the prize pool.

## Real-time and push

The host app is always in its own `user:{id}` room, and joins `tournament:{id}` while managing a tournament.

| Event | App reaction |
|---|---|
| `registration:created` | Badge on Dashboard, new row in Registrations, notification |
| `tournament:updated` | Refresh slots and status |
| `registration:updated` | Refresh the Registrations list |

Push notifications (data `{ type, tournamentId }`) open the matching tournament. After login the app sends its FCM token to `POST /auth/fcm-token`.

## Models

Same as the Player App, with the host-side view: `Tournament` includes `room` (always visible to the host) and `Registration` includes player info (`ffUid`, `ffName`, but not phone or email).

## Folder structure

```
host-app/lib/
├── core/
├── models/
├── services/      # auth_service, host_tournament_service, registration_service
├── providers/
├── screens/
│   ├── auth/
│   ├── dashboard/
│   ├── tournament_form/
│   ├── manage/
│   ├── registrations/
│   ├── room/
│   ├── results/
│   └── profile/
└── widgets/
```

## Build order

1. Project setup, theme, router, Dio client with mock mode
2. Auth and session
3. Dashboard and Create/Edit Tournament
4. Publish, Manage screen, status-based actions
5. Registrations: approve and reject
6. Room Setup, Start, Cancel
7. Enter Results
8. Socket events and push notifications
9. Connect to the real server and test end to end with the Player App

## Rules for whoever builds this

- Never call player-only endpoints for host features; use the `/host/...` ones.
- Do not invent endpoints. If something is missing, add it to `SERVER_PLAN.md` first.
- Results submission is final; confirm before sending.
- Never display another player's phone or email.
