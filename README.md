# Kricbuzz Live

Follow simulated cricket matches ball by ball, predict the runs in the next over, and compare your score with other fans. Each match has its own live scorecard, chat, prediction window and standings.

[Quick start](#quick-start) · [Architecture](#architecture) · [Testing](#testing) · [Monitoring](#monitoring)

## How a prediction works

1. Open a live match and choose **0–5**, **6–10** or **11+** runs before the prediction window closes.
2. The client follows the server deadline. Live events tell connected viewers when the window opens and locks.
3. When the over ends, a correct pick earns **10 points**. A miss earns **0**. The match ID, simulation cycle, innings and over identify the result, so a replayed fixture has its own scoring history.
4. Check your profile for accuracy and recent picks, or compare match and global standings.

The match analyst provides commentary and over summaries with a local fallback. Administrators can manage fixtures, pause or stop simulations, review chat messages and inspect service connectivity.

## Architecture

```mermaid
flowchart TD
  UI["Next.js web app"] -->|HTTP and WebSocket| Edge["Edge proxy"]
  UI --> Clerk["Clerk sign-in"]
  Edge -->|REST| Gateway["NestJS API gateway"]
  Edge -->|WebSocket| Live["Realtime service"]
  Gateway --> Services["Match, simulation, prediction, chat and AI services"]
  Services --> DB["Neon PostgreSQL via Prisma"]
  Services --> Cache["Redis"]
  Services -->|Match and fan events| Kafka["Kafka"]
  Kafka -->|Event consumers| Services
  Kafka --> Live
```

The diagram groups related services. The edge proxy exposes the API and WebSocket routes to the browser. The gateway checks authentication and account roles for protected requests.

| NestJS application | Internal port | Responsibility |
| --- | ---: | --- |
| api-gateway | 4000 | REST routes and access checks |
| auth-service | 4001 | Account and identity operations |
| match-service | 4002 | Scores, scorecards and ball history |
| simulator-service | 4003 | Fixture lifecycle and delivery timing |
| realtime-service | 4004 | WebSocket rooms and live updates |
| prediction-service | 4005 | Prediction windows, scoring and rankings |
| chat-service | 4006 | Match chat and moderation |
| ai-service | 4007 | Commentary and summaries |

The frontend uses Next.js App Router, React, TypeScript, TanStack Query and Clerk. The backend uses NestJS, KafkaJS, Prisma and Redis. Docker Compose runs the local application stack. PostgreSQL is hosted separately on Neon.

## Quick start

### Preview the interface

Use Node.js 22 and pnpm. Run these PowerShell commands from the repository root on a fresh checkout.

```powershell
Set-Location web
pnpm install --frozen-lockfile
Copy-Item .env.example .env.local
notepad .env.local
```

Set `NEXT_PUBLIC_PREVIEW=true`, save the file and run `pnpm dev`. Open [localhost:3000](http://localhost:3000). Preview uses sample data. Live scoring, account features and admin controls require the backend.

### Run the live stack

Stop the preview server first to free port 3000. Start Docker Desktop and use a development database and Clerk development instance.

1. Follow the [backend guide](services/README.md) to configure `services/.env`, initialize the database and prepare Kafka topics. The Compose check expects `DATABASE_URL`, `REDIS_URL`, `KAFKA_BROKERS` and `MATCH_INTERNAL_KEY` for the match service. Other services have additional settings.
2. Create `web/.env.local` from [the example](web/.env.example) if needed. Supply your Clerk publishable key and use the values below. Keep all backend credentials out of this file.
3. Run the commands below from the repository root. Review the migration status before starting against an existing database.

```dotenv
NEXT_PUBLIC_API_URL=http://localhost:4000/api
NEXT_PUBLIC_WS_URL=ws://localhost:4000/ws
NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY=
NEXT_PUBLIC_PREVIEW=false
```

```powershell
Set-Location services
pnpm install --frozen-lockfile
pnpm exec prisma generate
pnpm exec prisma validate
pnpm exec prisma migrate status
node docker-dev/check.cjs
docker compose up -d --build
docker compose ps -a
curl.exe -i http://localhost:4000/api/health
```

Expect HTTP 200 with `{"status":"ok"}`. Open [Matches](http://localhost:3000/matches). A running fixture is required for live events. See the [web guide](web/README.md) for frontend configuration.

## Testing

From `services/`, run the type check and unit tests first.

```powershell
pnpm exec tsc --noEmit
pnpm exec jest --runInBand --no-cache
```

With the local stack running and demo fixtures active, run the integration checks individually.

```powershell
pnpm run check:matches
pnpm run check:simulations
pnpm run check:ws
pnpm run check:windows
pnpm run check:predictions
pnpm run check:chat
pnpm run check:ai
```

From `web/`, verify the production build. Port 3002 keeps this smoke test separate from the Docker development server.

```powershell
pnpm exec tsc --noEmit
pnpm run build
pnpm exec next start -p 3002
```

### Recorded local results

| Check | Observed result |
| --- | --- |
| Jest | 17 tests passed across 14 suites |
| Integration scripts | All seven checks passed, including prediction deadlines and ordered replay |
| WebSocket delivery | All 50 clients received each of three sampled balls. Reconnection and replay passed |
| Prediction audit | 16 settled picks, 9 correct, 90 points and 56.25% accuracy. No duplicates or scoring discrepancies found in the checks |
| Production server | HTTP 200 for `/matches`, `/matches/demo` and `/admin` |
| Access checks | Anonymous protected requests returned 401. A signed-in account without admin access received 403 for simulations |

These results describe one local run. The WebSocket sample does not establish a capacity limit. A successful admin page request only verifies page delivery. The API checks permissions separately.

## Monitoring

The monitoring stack runs separately from the application. Start the application first. From the repository root, run each installer in order and verify its output before continuing.

```powershell
node scripts/monitoring/Kricbuzz-Prometheus.cjs
node scripts/monitoring/Kricbuzz-Grafana.cjs
node scripts/monitoring/Kricbuzz-WebSocket.cjs
node scripts/monitoring/Kricbuzz-Kafka.cjs
node scripts/monitoring/Kricbuzz-Redis.cjs
```

For optional Neon monitoring, run `node scripts/monitoring/Kricbuzz-Postgres.cjs prepare`. Review the private SQL file it generates and execute it in the intended Neon database before running `node scripts/monitoring/Kricbuzz-Postgres.cjs`. Keep the generated SQL and credentials outside Git.

- [Prometheus targets](http://localhost:9090/targets) shows scrape health. Check the API probe result separately for endpoint availability.
- [Grafana](http://localhost:3001) displays API latency, WebSocket handshakes, Kafka consumer lag, Redis activity and PostgreSQL sessions. Rate panels need multiple samples before they can display a trend.
