# Flowboard

A real-time collaborative team Kanban board built with **ASP.NET Core 9**, **SignalR**, **EF Core (SQLite)**, **React 19**, **TypeScript**, and **Vite**.

Drag a card in one tab and it lands in every other open tab instantly. Presence, activity history, board roles and column-level permissions all stay in sync over a single WebSocket connection. On top of that, a guarded **agentic automation loop** triages the board: it assigns unowned high-priority work, restores WIP limits, and flags stale cards — with a dry-run preview and an auditable run history.

## Highlights

- **Live card sync** — moves, creates, edits, deletes and column/board changes are broadcast through a strongly typed SignalR hub.
- **Optimistic UI** — card moves apply locally first, then reconcile with the server using board versions and operation IDs.
- **Conflict handling** — board versions use EF Core optimistic concurrency; a stale move is rejected and the client refreshes.
- **Presence** — see who is currently viewing the board, with multiple tabs per user collapsed into one avatar.
- **Permissions** — Owner / Admin / Member / Viewer board roles, plus per-column "members or admins" write access.
- **WIP limits** — per-column limits block new cards and moves when a column is full.
- **Activity history** — persisted timeline with actors, card context and pagination.
- **Agentic automation** — a perceive → plan → act → observe loop with deterministic policies, dry-run previews, per-board guardrails, background scheduling, and a persisted decision log.
- **Demo-first auth** — cookie authentication with PBKDF2 password hashing, seeded users and one-click role sign-in.

## Quick start

### Prerequisites

- .NET 9 SDK
- Node.js 20+ (Node 22 recommended)

### 1. Start the API

```powershell
cd server
dotnet run --launch-profile http
```

The API listens on <http://localhost:5080>. On first run it creates `server/flowboard.db` and seeds demo data.

### 2. Start the React dev server

In a second terminal:

```powershell
cd client
npm install
npm run dev
```

Open <http://localhost:5173>. Vite proxies `/api` and `/hubs` (including WebSockets) to the API on port 5080.

### 3. Try real-time collaboration

1. Open <http://localhost:5173> and sign in as **Maya Chen** (owner).
2. Open the board in a second tab. Both tabs share the same sign-in, which is ideal for watching your own changes land live.
3. Drag a card or change its status in the card dialog. Both tabs update without a refresh, and the activity drawer records the move.
4. As Maya (or Dev), click **Agent** in the board toolbar and try **Preview plan** and **Run agent**. On the seeded Product Launch board, `Build` starts over its WIP limit of 4, so the first run moves one card back to `Design`.

To test presence and roles with **two different users**, use a separate browser profile or private window for the second user. Authentication uses a single browser cookie, so signing in as another demo user in the same profile signs out the first one. A second host alias also gives an isolated cookie jar in development (for example, `http://[::1]:5173` beside `http://localhost:5173`).

## Demo accounts

All seeded accounts use the password **`demo123`**.

| User | Email | Seeded role on Product Launch |
| --- | --- | --- |
| Maya Chen | `maya@flowboard.dev` | Owner |
| Dev Patel | `dev@flowboard.dev` | Admin |
| Lena Ortiz | `lena@flowboard.dev` | Member |
| Sam Okafor | `sam@flowboard.dev` | Member |
| Jordan Lee | `jordan@flowboard.dev` | Viewer |

Seeded boards:

- **Product Launch** — `aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa`
- **Website Refresh** — `bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb`
- **Design System** — `cccccccc-cccc-4ccc-8ccc-cccccccccccc`

The `Review` column on Product Launch is admins-only, and `Build` has a WIP limit, so the seeded roles demonstrate restrictions immediately.

## Production build

Build the client once and copy it into the API's static-file folder:

```powershell
cd client
npm run build

cd ..\server
New-Item -ItemType Directory -Force -Path wwwroot | Out-Null
Copy-Item -Path ..\client\dist\* -Destination wwwroot -Recurse -Force
dotnet run --launch-profile http
```

Now the whole app is served from <http://localhost:5080>. `Program.cs` serves `wwwroot/index.html` as the SPA fallback for non-API routes.

## Project layout

```text
server/
  Program.cs                 App wiring: auth, SignalR, CORS, static files
  Contracts/Dtos.cs          DTOs, request records, event payloads
  Data/                      EF Core context + demo seed
  Endpoints/                 Minimal API auth, board and agent routes
  Models/Entities.cs         Board, Column, Card, Member, Activity, AgentRun, User
  Realtime/                  BoardHub, strongly typed client, broadcaster
  Services/                  BoardService, AgentPlanner, AgentService, AgentScheduler
  wwwroot/                   Production client build (created by the build step)

client/
  src/components/            Login, workspace, board, columns, cards, AgentPanel, dialogs
  src/hooks/                 SignalR connection lifecycle
  src/lib/                   Typed API client, event reducer, permissions, formatting
  src/styles/index.css       Design system and responsive layout
```

## How real-time updates work

1. The React client opens a SignalR connection to `/hubs/board` and calls `JoinBoard(boardId)`. The hub validates board membership before adding the connection to the board group.
2. Mutations go through REST (cards, columns, members) or the hub (`MoveCard`). The server persists the change, increments `Board.Version` inside the same EF Core save, writes an activity entry, then broadcasts a `BoardEvent` to the board group.
3. `MoveCard` carries `ExpectedVersion` and `OperationId`. The client applies the move optimistically, marks the card as syncing, and clears the marker when the matching event arrives. A version mismatch returns a conflict and the client refreshes.
4. `PresenceChanged` is broadcast when connections join, leave or drop. Online users are de-duplicated per board across tabs and reconnects.

## Board agent (agentic automation)

The agent is a bounded automation loop, not a chat window:

1. **Perceive** — load a tracked snapshot of columns, cards, labels, assignments and member workloads.
2. **Plan** — `AgentPlanner` evaluates the enabled policies and returns a ranked list of tool calls. Every call carries a human-readable reason, and `MaxActionsPerRun` bounds the plan.
3. **Act** — `AgentService` re-validates each call against current state (WIP capacity, already assigned, label present, column still exists). Rejected calls become skipped decisions with a reason instead of failing the run.
4. **Observe** — the run is persisted as an `AgentRun` with one `AgentAction` per decision, an activity entry is written per action, and card events go out over the same SignalR hub as human edits. Open tabs update without a refresh.

Policies are per board and admin-only:

| Policy | Behaviour |
| --- | --- |
| Own high-priority work | Assigns unowned `High` / `Urgent` cards to the eligible member with the lightest open workload. |
| Protect WIP limits | Moves the lowest-priority excess cards upstream to the nearest column with free capacity. |
| Flag stale work | Adds a `stale` label to active cards untouched past the stale window. |
| Background runs | Opt-in scheduler triages the board every `Agent:IntervalSeconds` (default 300s). |

Safety and guardrails:

- **Preview vs run** — previews are side-effect free and are stored with `Proposed` decisions; a run applies and records real changes.
- **Atomic apply** — all changes from one run are saved in a single EF Core save. If a human edit wins the optimistic-concurrency race, the run is recorded as `Failed` and nothing is applied.
- **Concurrency free** — the agent does not bypass the model: it uses the same activity table, board version, reducer events and WIP rules as your teammates.
- **Attribution** — every automated change is authored by **Flowbot**, a seeded system user with no board membership and no usable password.
- **Admin-only** — running or configuring the agent requires the `Admin` or `Owner` board role; other members get `403`.

Agent API:

| Method | Route | Purpose |
| --- | --- | --- |
| `GET` | `/api/boards/{boardId}/agent` | Guardrail settings plus the 12 most recent runs |
| `PUT` | `/api/boards/{boardId}/agent/settings` | Update policies, stale window and action budget |
| `POST` | `/api/boards/{boardId}/agent/run` | `{ "dryRun": true \| false }` — preview or apply |

To see it in action, sign in as Maya on **Product Launch** (which seeds `Build` at 5 cards against a WIP limit of 4), open **Agent**, preview the plan, then run it. Create a new unassigned `Urgent` card and run again to watch the agent assign it to the lightest-loaded teammate.

## Useful commands

```powershell
# Server build
cd server
dotnet build

# Client type-check + production build
cd client
npm run build

# Client preview of the production bundle
npm run preview
```

## Notes

- The SQLite database is intentionally checked out of source control; delete `server/flowboard.db` to reseed from scratch on the next run. The schema (including agent tables) is created with `EnsureCreated`, so an older database needs to be deleted once after pulling this feature.
- Cookies are `HttpOnly`, `SameSite=Lax`, and work through the Vite proxy in development.
- The client uses `@dnd-kit` for pointer and keyboard drag-and-drop, with a live drag overlay.
