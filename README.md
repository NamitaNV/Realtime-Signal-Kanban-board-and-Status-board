# Flowboard

A real-time collaborative team Kanban board built with **ASP.NET Core 9**, **SignalR**, **EF Core (SQLite)**, **React 19**, **TypeScript**, and **Vite**.

Drag a card in one tab and it lands in every other open tab instantly. Presence, activity history, board roles and column-level permissions all stay in sync over a single WebSocket connection.

## Highlights

- **Live card sync** — moves, creates, edits, deletes and column/board changes are broadcast through a strongly typed SignalR hub.
- **Optimistic UI** — card moves apply locally first, then reconcile with the server using board versions and operation IDs.
- **Conflict handling** — board versions use EF Core optimistic concurrency; a stale move is rejected and the client refreshes.
- **Presence** — see who is currently viewing the board, with multiple tabs per user collapsed into one avatar.
- **Permissions** — Owner / Admin / Member / Viewer board roles, plus per-column "members or admins" write access.
- **WIP limits** — per-column limits block new cards and moves when a column is full.
- **Activity history** — persisted timeline with actors, card context and pagination.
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
  Endpoints/                 Minimal API auth and board routes
  Models/Entities.cs         Board, Column, Card, Member, Activity, User
  Realtime/                  BoardHub, strongly typed client, broadcaster
  Services/                  BoardService, presence, password hashing, mapping
  wwwroot/                   Production client build (created by the build step)

client/
  src/components/            Login, workspace, board, columns, cards, dialogs
  src/hooks/                 SignalR connection lifecycle
  src/lib/                   Typed API client, event reducer, permissions, formatting
  src/styles/index.css       Design system and responsive layout
```

## How real-time updates work

1. The React client opens a SignalR connection to `/hubs/board` and calls `JoinBoard(boardId)`. The hub validates board membership before adding the connection to the board group.
2. Mutations go through REST (cards, columns, members) or the hub (`MoveCard`). The server persists the change, increments `Board.Version` inside the same EF Core save, writes an activity entry, then broadcasts a `BoardEvent` to the board group.
3. `MoveCard` carries `ExpectedVersion` and `OperationId`. The client applies the move optimistically, marks the card as syncing, and clears the marker when the matching event arrives. A version mismatch returns a conflict and the client refreshes.
4. `PresenceChanged` is broadcast when connections join, leave or drop. Online users are de-duplicated per board across tabs and reconnects.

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

- The SQLite database is intentionally checked out of source control; delete `server/flowboard.db` to reseed from scratch on the next run.
- Cookies are `HttpOnly`, `SameSite=Lax`, and work through the Vite proxy in development.
- The client uses `@dnd-kit` for pointer and keyboard drag-and-drop, with a live drag overlay.
