# Kricbuzz Live

A full-stack, event-driven cricket simulation platform. Follow matches ball by ball, explore live scorecards and match analytics, predict the next over, compete on leaderboards, chat with other fans and ask an AI-powered match analyst questions.

Kricbuzz generates its own simulated cricket matches. Scores, player performances and win probabilities belong to these simulations; they are independent of real-world cricket feeds and betting markets.

[Features](#features) · [Architecture](#architecture) · [How it works](#how-it-works) · [Quick start](#quick-start) · [Deployment](#deployment) · [Testing](#testing) · [Monitoring](#monitoring)

**Backend:** [API health endpoint](https://kricbuzz-live-server.onrender.com/api/health) (the free instance may take time to wake up).

## Features

| Area            | What you can do                                                                                                                     |
| --------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| Live matches    | Follow deliveries, wickets, extras, innings changes, targets, current and required run rates.                                       |
| Match centre    | View batting and bowling figures, partnerships, the players on the pitch and ball-by-ball commentary.                               |
| Match analytics | Compare innings through scoring and run-rate graphs, explore wicket markers and view live simulation-based win probabilities.       |
| Milestones      | See celebrations and commentary highlights for fifties, centuries, bowling milestones, hat-tricks, partnerships and the final over. |
| Predictions     | Choose the next-over run range before the deadline, earn points and track prediction history.                                       |
| Leaderboards    | Compare match standings and global performance.                                                                                     |
| AI analyst      | Ask short or contextual questions about the match, receive over summaries and use local score calculations when AI is unavailable.  |
| Live chat       | Participate in match-specific discussions, with administrator moderation.                                                           |
| Fan profile     | Review recent picks, points, accuracy and account information.                                                                      |
| Administration  | Create fixtures, manage simulations, review users and chat, inspect engagement, service connectivity and activity history.          |

Player names represent the simulation squads. AI explanations may be imperfect; the scorecard and match engine are the authoritative source for simulated results.

## Architecture

Kricbuzz is organized as a monorepo with eight NestJS applications and a Next.js frontend. Domain boundaries separate match state, scheduling, predictions, messaging, identity and commentary.

### Local development with Docker Compose

```mermaid
flowchart TD
    UI["Next.js frontend"] -->|HTTP and WebSocket| Edge["Local edge proxy"]
    UI --> Clerk["Clerk identity"]
    Edge --> Gateway["API gateway"]
    Gateway --> Auth["Auth service"]
    Gateway --> Match["Match and simulator services"]
    Gateway --> Fan["Prediction, chat and AI services"]
    Gateway --> Live["Realtime service"]
    subgraph Data["Data and events"]
        DB["PostgreSQL + Prisma"]
        Redis["Redis"]
        Kafka["Apache Kafka"]
    end
    Auth --> DB
    Match --> DB
    Match --> Kafka
    Fan --> DB
    Fan --> Redis
    Kafka --> Fan
    Kafka --> Live
    Fan -->|Fan and AI events| Kafka
    Live --> Redis
    Live -->|WebSocket frames via gateway| UI
```

The diagram shows logical responsibilities. The local edge proxy forwards TCP traffic, including WebSocket upgrades, to the application listeners. The gateway handles REST access and routing. Kafka decouples the producers and consumers of domain events.

### Application responsibilities

| Application          | Responsibility                                                                              |
| -------------------- | ------------------------------------------------------------------------------------------- |
| `api-gateway`        | HTTP entry point, request routing, authentication and role checks.                          |
| `auth-service`       | Clerk identity integration, local account state and Clerk webhook handling.                 |
| `match-service`      | Authoritative match state, delivery processing, persisted score snapshots and ball history. |
| `simulator-service`  | Fixture creation, timing, lifecycle controls and scheduling deliveries.                     |
| `realtime-service`   | WebSocket rooms, ordered delivery updates, reconnect and replay support.                    |
| `prediction-service` | Prediction windows, deadline enforcement, settlement and ranking calculations.              |
| `chat-service`       | Chat messages, Gemini-assisted moderation (HTTP 422 for rejected abuse) and approved-message events.                                      |
| `ai-service`         | Match context, commentary, summaries, Gemini integration and local fallback.                |

Internal ports are implementation details managed through environment variables and Docker configuration. The admin connectivity panel presents service names and reachability without displaying these ports.

### Technology stack and design decisions

| Layer           | Technology                            | Purpose                                                                                       |
| --------------- | ------------------------------------- | --------------------------------------------------------------------------------------------- |
| Frontend        | Next.js App Router, React, TypeScript | Match pages, interactive components and admin screens.                                        |
| Client data     | TanStack Query                        | REST fetching, cache management and refresh after realtime events.                            |
| Backend         | NestJS, TypeScript                    | Modular applications, dependency injection, controllers and reusable libraries.               |
| Database        | Neon PostgreSQL                       | Durable match data, accounts, predictions, chat, event records and audit history.             |
| Database access | Prisma, PostgreSQL adapter            | Typed data access, transactions and versioned schema migrations.                              |
| Messaging       | Apache Kafka, KafkaJS                 | Keyed event delivery, consumer groups, replay and asynchronous processing in the local stack. |
| Cache           | Redis                                 | Temporary state and frequently accessed data.                                                 |
| Live transport  | WebSockets                            | Match updates and fan events over persistent browser connections.                             |
| Identity        | Clerk                                 | Session tokens and signed identity webhooks, with server-side access checks.                  |
| AI              | Google Gemini                         | Optional natural-language analysis.                                                           |
| Containers      | Docker, Docker Compose                | Reproducible builds and local orchestration.                                                  |
| Observability   | Prometheus, Grafana                   | Availability, latency, message-system and infrastructure metrics.                             |
| Deployment      | Vercel, Render, Neon                  | Independently hosted frontend, compact backend and durable database.                          |

## How it works

### 1. Match simulation and event delivery

An administrator creates a fixture, selects the teams and configures its overs and timing. The simulator schedules deliveries. The match service runs the cricket engine to determine outcomes and update the innings state.

```mermaid
sequenceDiagram
    participant S as Simulator
    participant M as Match service
    participant D as PostgreSQL
    participant B as Event bus
    participant W as Realtime service
    participant U as Browser
    S->>M: Trigger delivery
    M->>D: Commit ball, score and outbox events
    M->>B: Publish pending events
    B->>W: Deliver match event
    W->>U: Send WebSocket update
    U->>M: Refresh REST data through gateway when needed
```

The match transaction records the ball, updates the snapshot and stores outgoing events together. An outbox worker publishes pending records, allowing delivery to be retried if publication fails after the database commit. Consumers must tolerate retries and duplicates. In Kafka mode, the producer requests acknowledgements from all in-sync replicas (`acks: -1`). The consumer retries failed handlers and publishes exhausted failures to a dead-letter topic. This is not an end-to-end exactly-once guarantee.

A match ID, simulation cycle and sequence number distinguish the deliveries of each fixture replay. In the local stack, Kafka uses match-related keys for partition routing. Ordering is scoped to the partition; the client also uses sequence numbers to recover missed ball updates when reconnecting.

Example domain events include:

- `match.ball.created` and `match.over.completed`
- `match.innings.completed` and `match.completed`
- `prediction.scored` and `leaderboard.updated`
- `chat.message.approved`
- `ai.commentary.generated` and `ai.summary.generated`

The frontend combines REST snapshots, recent ball history and WebSocket updates. It refetches relevant data after events and reconnects using the match sequence. This keeps the live scoreboard, scorecard and graphs aligned with persisted state.

### 2. Prediction lifecycle

```mermaid
stateDiagram-v2
    [*] --> Open
    Open --> Locked: Deadline reached
    Locked --> Settled: Over completed
    Settled --> [*]
```

1. Open a live match and choose **0–5**, **6–10** or **11+** runs for the upcoming over.
2. The server determines the deadline. Realtime events inform connected viewers when the window opens and locks.
3. The server rejects late or invalid picks. An exact settled prediction earns **10 points**, an adjacent bucket earns **3 points**, and a non-adjacent miss earns **0 points**. Accuracy counts exact picks only. Previously settled historical results retain their original points.
4. Match ID, cycle, innings and over identify the scoring context. Replaying a fixture creates a separate prediction history.
5. View the result in your profile, match leaderboard and global standings.

The frontend countdown is a presentation of the backend deadline. Score settlement depends on actual simulated over results. Points are for entertainment and have no monetary value.

### 3. Cricket analytics and milestones

The scorecard and innings comparison use match snapshots and delivery history. Run rate is calculated using legal balls faced. Wides and no-balls can add runs without consuming a legal delivery.

The win-probability component estimates outcomes from the simulator's delivery distribution, wickets, balls remaining, runs and free-hit state. It includes a tie probability. Player reputation and historical real-world results are excluded.

Batting, bowling and partnership milestones are derived from delivery history. Temporary celebration banners accompany the delivery commentary highlights when a milestone is detected. Historical data must be complete enough to calculate milestones reliably.

### 4. AI analysis and commentary

The analyst receives match context and questions from signed-in users. Common score queries such as runs needed, balls remaining and top scorer can use local calculations. Gemini can provide natural-language explanations when configured and available.

Commentary and summaries have local fallbacks. The frontend formats player names consistently, enriches delivery descriptions and checks the current innings when displaying summaries. Local responses keep basic match analysis usable when the AI service is disabled, rate-limited or unavailable.

Questions and match data may be sent to Gemini. Avoid submitting personal or sensitive information.

### 5. Identity, fan interaction and administration

- Clerk manages sign-in and issues session tokens. The gateway verifies protected requests and enforces account roles.
- Signed identity webhooks synchronize account information. Server-side permissions protect administrative and moderation operations.
- Chat, predictions and analyst questions are associated with the relevant match and account. Public score and match information can be browsed without signing in.
- Administrators use fixture controls and operational panels to manage simulations, review chat messages and inspect activity.

Credentials, webhook signing secrets and internal service keys belong in backend environment variables. Only public client configuration is exposed to the browser.

## Repository structure

```text
kricbuzz-live/
├── web/                       Next.js frontend
│   ├── app/                   Pages, API client and components
│   └── public/                Static assets
├── services/                  NestJS monorepo
│   ├── apps/                  Eight backend applications
│   ├── libs/
│   │   ├── common/            Reusable backend utilities
│   │   ├── contracts/         Shared contracts
│   │   ├── cricket-engine/    Cricket simulation rules
│   │   ├── database/          Prisma schema, migrations and client
│   │   ├── kafka/             Event contracts and publishing
│   │   └── redis/             Cache integration
│   ├── docker-dev/             Local Docker build and edge proxy
│   ├── render/                 Compact deployment and smoke test
│   ├── monitoring/             Exporters and monitoring configuration
│   ├── tests/integration/      Integration checks
│   ├── docker-compose.yml
│   ├── docker-compose.override.yml
│   └── prisma7.config.ts
└── scripts/monitoring/         Monitoring installers
```

## Quick start

Prerequisites: Node.js 22, pnpm, Docker Desktop (Linux containers), a development Neon PostgreSQL database and a Clerk development instance. PowerShell commands below are for Windows.

### Preview the interface

From the repository root:

```powershell
Set-Location web
pnpm install
Copy-Item .env.example .env.local
notepad .env.local
```

Set `NEXT_PUBLIC_PREVIEW=true`, then run `pnpm dev` and open [localhost:3000](http://localhost:3000). Sample data is illustrative. Live scoring, authentication and administrative operations require the backend.

### Configure the live stack

Stop the preview server before starting Compose. Configure `services/.env` using your development credentials and existing configuration. Never commit the actual environment files.

| Setting                           | Purpose                                                               |
| --------------------------------- | --------------------------------------------------------------------- |
| `DATABASE_URL`                    | Application PostgreSQL connection, typically the pooled Neon URL.     |
| `DIRECT_URL`                      | Direct connection to the same database for Prisma migration commands. |
| `REDIS_URL`                       | Redis connection (Compose supplies its internal address).             |
| `KAFKA_BROKERS`                   | Kafka broker list (Compose supplies its internal address).            |
| `CLIENT_URL`                      | Allowed browser origin, locally `http://localhost:3000`.              |
| `MATCH_INTERNAL_KEY`              | Random secret shared by internal match operations.                    |
| `CLERK_PUBLISHABLE_KEY`           | Clerk instance publishable key.                                       |
| `CLERK_SECRET_KEY`                | Backend Clerk credentials.                                            |
| `CLERK_WEBHOOK_SIGNING_SECRET`    | Secret for verifying signed Clerk webhooks.                           |
| `AI_ENABLED`                      | Enables optional Gemini calls.                                        |
| `GEMINI_API_KEY`, `GEMINI_MODEL`  | Credentials and selected model when AI is enabled.                    |
| `AI_EVERY_BALL`, `AI_DAILY_LIMIT` | Optional controls for AI usage.                                       |

Other service-specific settings are documented in the code and [backend guide](services/README.md). Set `MATCH_DEMO_ENABLED` as required when running integration checks with demo fixtures.

In `web/.env.local`, configure:

```dotenv
NEXT_PUBLIC_API_URL=http://localhost:4000/api
NEXT_PUBLIC_WS_URL=ws://localhost:4000/ws
NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY=
NEXT_PUBLIC_PREVIEW=false
```

Supply the actual Clerk publishable key. The frontend configuration is bundled at build time.

### Initialize and launch

From the repository root, install frontend dependencies first so the Compose prerequisite check can find the web lockfile. Use the committed lockfile when available.

```powershell
pnpm --dir web install
Set-Location services
pnpm install --frozen-lockfile
pnpm exec prisma generate --config prisma7.config.ts
pnpm exec prisma validate --config prisma7.config.ts
pnpm exec prisma migrate status --config prisma7.config.ts
```

For a new, intended development database, apply the existing migrations:

```powershell
pnpm exec prisma migrate deploy --config prisma7.config.ts
```

Review migration status and database identity before modifying an existing database. Then start Docker Desktop and run:

```powershell
node docker-dev/check.cjs
docker compose up -d --wait kafka redis
pnpm exec tsc -p tsconfig.kafka.json
cmd.exe /d /c "set KAFKA_BROKERS=localhost:9092&& node .kafka-test/kafka-smoke.js"
docker compose up -d --build
docker compose ps -a
curl.exe -i http://localhost:4000/api/health
```

Expect HTTP 200 with `{"status":"ok"}`. The Kafka smoke script provisions the development topics and verifies a producer/consumer round trip. Continue with the application startup only after the smoke script prints `PASS Kafka round trip`. Open [Matches](http://localhost:3000/matches) and use an authorized admin account to create and start a fixture. A running fixture is required for live events. See the [web guide](web/README.md).

To stop the stack without deleting persisted volumes, run `docker compose down` from `services/`.

## Deployment

### Current hosted architecture

```mermaid
flowchart TD
    Browser["Browser"] --> Web["Vercel / Next.js"]
    Browser -->|HTTPS and WSS| API["Render web service / API gateway"]
    Browser --> Clerk["Clerk"]
    subgraph Render["Single backend instance"]
        API --> Apps["Eight NestJS applications / one Node process"]
        Apps --> Bus["Local event dispatch"]
        Bus --> Apps
    end
    Apps --> DB["Neon PostgreSQL"]
    Apps --> KV["Render Key Value / Redis-compatible"]
    Apps --> Gemini["Google Gemini, optional"]
```

The source architecture retains the eight NestJS apps. To fit the free Render instance, the Docker build uses `services/render/prepare.cjs` to bundle them into a single process and replace Kafka transport with local event dispatch backed by the SQL outbox. This change happens inside the deployment image. The Docker Compose environment still uses Kafka.

| Setting              | Hosted configuration                        |
| -------------------- | ------------------------------------------- |
| Backend              | Docker web service on Render                |
| Root directory       | `services`                                  |
| Dockerfile path      | `./render/Dockerfile` relative to that root |
| Docker build context | `.`                                         |
| Health check         | `/api/health`                               |
| Database             | Dedicated Neon PostgreSQL database          |
| Cache                | Render Key Value in the same region         |
| Frontend             | Next.js project on Vercel, root `web`       |

Use the [Render deployment guide](services/render/README.md) for the isolated deployment smoke test and backend environment variables. Run migrations against the intended hosted database before starting a new backend deployment.

Set the Vercel frontend variables to the deployed API and WebSocket endpoints:

```dotenv
NEXT_PUBLIC_API_URL=https://kricbuzz-live-server.onrender.com/api
NEXT_PUBLIC_WS_URL=wss://kricbuzz-live-server.onrender.com/ws
NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY=
NEXT_PUBLIC_PREVIEW=false
```

Set backend `CLIENT_URL` to the exact Vercel browser origin. Register the Clerk webhook at the backend's `/api/webhooks/clerk` with the matching signing secret. Keep private credentials in provider environment settings.

### Deployment trade-offs

- The free-tier backend can sleep after inactivity. Cold starts delay requests, and background simulations are interrupted while the process is stopped.
- The compact backend has one instance and local event dispatch. Kafka offsets, broker replay, independent consumer scaling and Kafka dead-letter processing are available in the Kafka-based architecture, but not in this deployment mode.
- Redis-compatible free cache storage should be treated as disposable. Persistent match records live in PostgreSQL.
- The local Kafka configuration uses a single broker with replication factor one. It demonstrates event streaming, but does not provide multi-broker fault tolerance.
- Independently scaled services, continuous simulations and highly available Kafka require additional infrastructure and operational planning.

The architecture supports experimenting with distributed systems locally while keeping the public deployment within a small resource budget. Free-provider quotas and availability may change.

## Testing

From `services/`, run static checks and unit tests:

```powershell
pnpm exec tsc --noEmit
pnpm exec jest --runInBand --no-cache
```

With the development stack running, the appropriate environment configured and demo fixtures active, execute the integration checks individually:

```powershell
pnpm run check:matches
pnpm run check:simulations
pnpm run check:ws
pnpm run check:windows
pnpm run check:predictions
pnpm run check:chat
pnpm run check:ai
```

From `web/`, verify the frontend production build:

```powershell
pnpm exec tsc --noEmit
pnpm run build
pnpm exec next start -p 3002
```

Port 3002 keeps this check separate from the Docker development frontend.

From the repository root, test the compact Render build in an isolated, disposable Docker Compose project:

```powershell
node services/render/test.cjs
```

This checks backend startup, access rejection, fixture creation and consecutive live ball delivery within the configured test resource limits. Test credentials and databases must remain isolated from real deployments.

### Recorded local results

| Check                      | Observed result                                                                                                                    |
| -------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| Jest                       | 17 tests passed across 14 suites.                                                                                                  |
| Integration scripts        | All seven checks passed, including prediction deadlines and ordered replay.                                                        |
| WebSocket delivery         | All 50 clients received each of three sampled balls. Reconnection and replay passed.                                               |
| Prediction audit           | 16 settled picks, 9 correct, 90 points and 56.25% accuracy. No duplicates or scoring discrepancies found in the checks.            |
| Production server          | HTTP 200 for `/matches`, `/matches/demo` and `/admin`.                                                                             |
| Access checks              | Anonymous protected requests returned 401; a non-admin signed-in account received 403 for simulations.                             |
| Compact backend smoke test | Health and unsigned-request checks passed, followed by two live ball frames. A recorded run peaked at 212 MiB including the probe. |
| Hosted database setup      | Eight Prisma migrations applied successfully; migration status reported an up-to-date schema.                                      |

These are historical observations from development and deployment checks, not fresh benchmark results. The WebSocket sample does not establish a capacity limit. A successful admin page response verifies page delivery, while separate API tests verify permissions.

## Monitoring

Monitoring runs separately from the application. Start the local stack first. From the repository root, run the installers in order and verify their output:

```powershell
node scripts/monitoring/Kricbuzz-Prometheus.cjs
node scripts/monitoring/Kricbuzz-Grafana.cjs
node scripts/monitoring/Kricbuzz-WebSocket.cjs
node scripts/monitoring/Kricbuzz-Kafka.cjs
node scripts/monitoring/Kricbuzz-Redis.cjs
```

For optional Neon monitoring, run `node scripts/monitoring/Kricbuzz-Postgres.cjs prepare`. Review the generated private SQL and execute it only in the intended Neon database before running `node scripts/monitoring/Kricbuzz-Postgres.cjs`. Keep generated credentials and private SQL outside Git.

| Panel                                               | What it measures                                                                                                                     |
| --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| [Prometheus targets](http://localhost:9090/targets) | Exporter scrape status. Check the API probe separately for endpoint availability.                                                    |
| [Grafana](http://localhost:3001)                    | API latency, WebSocket handshakes, Kafka consumer lag, Redis activity and PostgreSQL sessions. Rate panels require multiple samples. |
| Admin service connectivity                          | TCP reachability from the gateway, refreshed every 30 seconds.                                                                       |
| Admin activity and analytics                        | Administrative changes, simulation activity, predictions and chat engagement.                                                        |

TCP reachability confirms that a listener accepts a connection. It does not prove that every application dependency or operation is healthy. Use application logs, database checks and integration tests when investigating failures.

## Engineering focus

Kricbuzz brings together simulation, realtime communication, asynchronous events, durable persistence, authentication, analytics, AI integration and cost-aware deployment in one product. The project is designed for practical exploration of service boundaries, event consistency, failure recovery and the trade-offs between local infrastructure and a constrained hosted environment.

The simulation, AI output and prediction points are intended for learning and entertainment.

### Chat AI moderation configuration

Set `CHAT_AI_MODERATION_ENABLED=true` and the backend-only `GEMINI_API_KEY` for Gemini moderation. `CHAT_MODERATION_MODEL` optionally overrides the shared Gemini model; `CHAT_MODERATION_DAILY_LIMIT` (default 100) caps moderation API attempts separately from analyst usage. Abuse rejected by the local high-confidence check or the AI classifier returns HTTP 422 and is not inserted. Only an approved message is broadcast automatically. Missing configuration, quota exhaustion, uncertain results or provider failures send messages to the private moderator queue. Chat text may be sent to Google Gemini; do not submit personal details.
