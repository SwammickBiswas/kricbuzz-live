# Kricbuzz Live — System Architecture

[Project overview and setup](README.md)

Kricbuzz Live is an event-driven, full-stack cricket simulation and fan-engagement platform. It produces simulated match deliveries, streams live scores, supports time-limited predictions, maintains leaderboards, enables moderated chat and provides contextual AI analysis. Match results and player statistics are simulated, and prediction points have no monetary value.

## 1. Architecture at a glance

The repository is organized into a Next.js frontend and eight NestJS applications with shared TypeScript libraries. Two deployment profiles use the same application logic: a Kafka-based local development environment and a compact hosted environment for a resource-constrained demo.

### Local development

```mermaid
flowchart TD
    Browser["Browser / Next.js"]
    Clerk["Clerk identity"]
    Edge["Docker edge proxy"]
    Gateway["API gateway"]
    Browser -->|REST and WebSocket| Edge
    Browser --> Clerk
    Edge --> Gateway
    Gateway --> Auth["Auth service"]
    Gateway --> Match["Match service"]
    Gateway --> Sim["Simulator service"]
    Gateway --> Pred["Prediction service"]
    Gateway --> Chat["Chat service"]
    Gateway --> AI["AI service"]
    Gateway -->|WebSocket upgrade| RT["Realtime service"]
    Sim -->|Internal HTTP| Match
    Auth --> DB[("Neon PostgreSQL")]
    Match --> DB
    Sim --> DB
    Pred --> DB
    Chat --> DB
    AI --> DB
    Match -->|Outbox relay| Kafka["Apache Kafka"]
    Kafka -->|Match events| Match
    Kafka --> Pred
    Kafka --> AI
    Chat --> Cache[("Redis")]
    Match --> Cache
    Pred --> Cache
    AI --> Cache
    Cache -->|Pub/Sub| RT
    RT -->|Replay missing balls| Match
    AI --> Gemini["Google Gemini, optional"]
    RT -->|Live frames via gateway| Browser
```

The gateway is the application entry point for REST traffic and public WebSocket upgrades. Domain events coordinate services, while Redis Pub/Sub distributes live notifications to the realtime service. PostgreSQL is the authoritative store. The frontend uses REST snapshots to recover state and WebSockets to follow changes.

The local Docker edge proxy provides network access to the gateway. The application also has an authentication webhook route. Internal service addresses and ports are deployment configuration rather than public API contracts.

### Service responsibilities

| Application | Responsibility | Main dependencies |
| --- | --- | --- |
| `api-gateway` | Routes public requests, verifies sessions and role permissions, forwards WebSocket upgrades. | Clerk, internal HTTP |
| `auth-service` | Synchronizes Clerk identities and maintains local user state, including disabled or blocked accounts. | Clerk webhooks, PostgreSQL |
| `match-service` | Owns delivery transitions, persisted match snapshots, scorecards, replay history and publishing match outbox events. | Cricket engine, PostgreSQL, Kafka, Redis |
| `simulator-service` | Schedules deliveries, starts and controls fixture cycles, manages timing and automatic repeat. | PostgreSQL, match service |
| `prediction-service` | Opens prediction windows, validates submissions, settles points and computes leaderboards. | PostgreSQL, Kafka, Redis |
| `realtime-service` | Manages WebSocket connections and match rooms, fan-out, presence, ordered replay and reconnect recovery. | Redis Pub/Sub, match service |
| `chat-service` | Validates and stores chat messages, enforces moderation and rate limits, distributes visible changes. | PostgreSQL, Redis, event publishing |
| `ai-service` | Builds contextual commentary and summaries, answers match questions, applies local fallbacks and optional Gemini calls. | PostgreSQL, Redis, Kafka, Gemini |

Shared libraries under `services/libs/` provide the cricket engine, database access, Redis integration, event contracts and common backend utilities. Prisma manages the PostgreSQL schema and migrations. Service boundaries are logical; the current implementation shares a database rather than using a separate database per service.

## 2. Technology choices

| Technology | Why it is used |
| --- | --- |
| Next.js App Router, React, TypeScript | Typed frontend, route-specific match pages and interactive match centre. |
| TanStack Query | Snapshot fetching, client cache management and event-triggered revalidation. |
| NestJS | Modules, dependency injection, controllers, shared libraries and explicit domain boundaries. |
| PostgreSQL on Neon, Prisma | Relational constraints, SQL transactions, typed persistence and migrations. |
| Apache Kafka and KafkaJS | Durable event streaming, keyed partitions, independent consumer groups and retry handling in the local profile. |
| Redis | Low-latency score snapshots, short-lived leaderboard caches, rate limiting, presence and transient Pub/Sub. |
| WebSockets | Persistent browser connections for time-sensitive match updates. |
| Clerk | Managed session and identity lifecycle; backend retains authorization decisions. |
| Google Gemini | Optional language-based commentary and analysis grounded in match data. |
| Docker Compose | Reproducible local infrastructure and service startup. |
| Prometheus and Grafana | Operational metrics, availability checks and diagnostic dashboards. |
| Vercel and Render | Hosted frontend and cost-constrained backend demonstration. |

## 3. Data model

The following ER diagram reflects the Prisma schema in `services/libs/database/prisma/schema.prisma`. Outbox and processed-event records are independently keyed infrastructure tables; they do not have foreign-key relations to match or user entities.

```mermaid
erDiagram
    USER ||--o| FAN_PROFILE : has
    USER ||--o{ PREDICTION : submits
    USER ||--o{ CHAT_MESSAGE : writes
    USER ||--o{ MATCH_QUESTION : asks
    MATCH ||--o{ MATCH_CYCLE : contains
    MATCH ||--o| SIMULATION : schedules
    MATCH_CYCLE ||--o{ INNINGS : contains
    MATCH_CYCLE ||--o{ CHAT_MESSAGE : scopes
    MATCH_CYCLE ||--o{ MATCH_QUESTION : scopes
    INNINGS ||--o{ OVER : contains
    OVER ||--o{ BALL : contains
    OVER ||--o{ PREDICTION : settles
    PLAYER ||--o{ BALL : striker
    PLAYER ||--o{ BALL : partner
    PLAYER ||--o{ BALL : bowler
    PLAYER o|--o{ BALL : dismissed
```

| Entity | Primary key | Important data |
| --- | --- | --- |
| User (mapped to `users`) | id | Unique Clerk ID and email, role, blocked/disabled state |
| FanProfile | userId | Nickname and favourite team |
| Match | id | Current cycle, latest sequence and JSON snapshot |
| Simulation | matchId | Status, revision, next scheduled action, delivery/window/interval timing |
| MatchCycle | matchId, cycle | Teams, overs limit, phase, result and timestamps |
| Innings | matchId, cycle, number | Batting team, target, runs, wickets, legal balls and summary |
| Over | matchId, cycle, innings, number | Runs, legal balls, state, prediction deadline and completion time |
| Player | id | Name and team |
| Ball | matchId, seq | Cycle/innings/over, player relations, dismissal, extras, runs and score after delivery |
| Prediction | matchId, cycle, innings, over, userId | Bucket, points, creation and settlement timestamps |
| ChatMessage | id | User, match cycle, message, moderation state and creation time |
| MatchQuestion | id | User, match cycle, question, answer and source sequence |
| OutboxEvent | id | Unique ordered position, topic, key, JSON payload and publication timestamp |
| ProcessedEvent | groupId, eventId | Consumer-event tracking record for deduplication where used |
| AdminActivity | id | Event, subject and timestamp |

### Important invariants

- `Match.id` identifies a fixture across repeats; `currentCycle` identifies its active simulation. Historical cycles remain distinct.
- `Ball(matchId, seq)` is unique; delivery sequence increases across a fixture's transitions, enabling ordered replay.
- Innings and overs are scoped by cycle, preventing data from different replays from being confused.
- The compound prediction primary key prevents a user from submitting more than one pick for the same over and cycle.
- A prediction with `scoredAt = null` is unsettled. An abandoned over is marked settled with null points, rather than counted as an ordinary incorrect pick.
- A question records `asOfSeq` to preserve its match context at the time of the answer.
- Indexed ball history, prediction lookups, chat history and pending outbox records support common access paths.
- PostgreSQL preserves durable state. Redis is replaceable and must not be treated as the final record of a score or prediction.

## 4. Match simulation and realtime flow

```mermaid
sequenceDiagram
    participant S as Simulator
    participant M as Match service
    participant P as PostgreSQL
    participant K as Event bus
    participant R as Redis
    participant W as Realtime service
    participant G as API gateway
    participant U as Browser
    S->>M: Due delivery with revision and expected sequence
    M->>P: Lock simulation and match; validate current state
    M->>M: Compute next cricket transition
    M->>P: Commit ball, snapshot, innings/over updates and outbox
    M->>K: Relay committed event
    K->>M: Score-cache consumer
    M->>R: Update cache and publish notification
    R->>W: Match event
    W->>G: WebSocket frame
    G->>U: Live update
    U->>G: REST refetch when needed
    G->>M: Fetch authoritative state/history
```

The simulator identifies due running fixtures using persisted scheduling fields. The match service validates the revision and expected sequence inside a transaction, with row locks on the simulation and match rows. These guards prevent a stale scheduled delivery from silently overwriting a newer transition.

The cricket engine handles runs, extras, wickets, legal deliveries, strike changes, free hits, innings boundaries and chase completion. The frontend derives scorecards, partnership figures, innings graphs and milestone displays from the match data. Win probability is a simulation estimate based on delivery odds and remaining cricket resources; it is not a forecast of real-world matches.

On a connection to `/ws?matchId=<id>&since=<seq>`, the realtime service joins a match room and requests missing ball history from the match service. Redis notifications arriving during replay are queued, duplicates are discarded by sequence, and gaps trigger recovery. The browser can reconnect with its last known sequence. Non-ball notifications are transient; relevant REST data is refreshed to rebuild current state. Bounded queues, heartbeat checks and buffered-send limits reduce the impact of slow connections.

## 5. Event delivery and consistency

### Kafka and Redis play different roles

Kafka is the durable event transport in local development. Redis is used for the score projection, ephemeral state and low-latency fan-out. Redis Pub/Sub has no durable replay history, so clients recover missing deliveries through persisted ball history rather than relying on Pub/Sub alone.

| Event topic | Purpose |
| --- | --- |
| `match.ball.created` | Committed delivery event; drives the score cache and match commentary |
| `match.over.completed` | Triggers settlement, new-window updates and over summaries |
| `match.innings.completed` | Signals innings transition and prediction reconciliation |
| `match.completed` | Signals the final match result |
| `notification.wicket` | Wicket-related domain notification |
| `ai.commentary.generated`, `ai.summary.generated` | Commentary and summary events |
| `chat.message.approved` | Approved chat event |
| `prediction.scored`, `leaderboard.updated` | Prediction and leaderboard event contracts |
| `kricbuzz.smoke`, `kricbuzz.dlq` | Development smoke-test and dead-letter topics |

These names are the Kafka topic catalog. Not every UI update is implemented as a Kafka event: prediction window/leaderboard frames, chat and AI updates also use Redis channels such as `match:<id>:windows`, `match:<id>:leaderboard`, `match:<id>:chat` and `match:<id>:ai`.

### Transactional outbox and failure recovery

Persisting match state and its outbox records in the same SQL transaction closes the gap between recording a delivery and announcing it. The relay reads unpublished records in order, publishes an event with its ID and match routing key, then marks it published. If publishing fails, the record remains pending.

Kafka producers request all in-sync replica acknowledgements (`acks: -1`), and the consumer implementation retries failed handlers before sending exhausted failures to the dead-letter topic. The local broker uses three partitions and replication factor one; it has no broker redundancy. Partition ordering is not global ordering across topics.

A crash between publish and marking the outbox row can cause duplicates. Consumers must therefore tolerate redelivery. Sequence checks protect score updates, and database constraints plus guarded settlement protect prediction state. This is not a claim of end-to-end exactly-once delivery.

The score cache can be restored from PostgreSQL after gaps. The prediction service also periodically reconciles unsettled completed or abandoned overs, so a missed event does not permanently prevent settlement while the backend is running.

## 6. Prediction lifecycle

```mermaid
stateDiagram-v2
    [*] --> OPEN
    OPEN --> LOCKED: Deadline or delivery transition
    LOCKED --> COMPLETE: Over ends
    OPEN --> ABANDONED: Over cancelled
    LOCKED --> ABANDONED: Over cancelled
    COMPLETE --> [*]: Settle 10, 3 or 0 points
    ABANDONED --> [*]: Void pick
```

1. The match state supplies the next eligible over and a server-derived closing deadline.
2. A window event updates the connected fan's countdown; REST returns the current window and server time.
3. A signed-in fan submits match ID, cycle, innings, over and bucket (`LOW`, `MEDIUM`, `HIGH`).
4. The database checks account eligibility, current cycle, over state, deadline and uniqueness. Client timestamps cannot extend the window.
5. The actual total for the completed over determines the result: 0–5, 6–10, or 11+ runs. Exact picks receive 10 points, adjacent buckets receive 3, and non-adjacent misses receive 0. Accuracy and streaks count exact picks only. Historical settled picks retain their original points.
6. Settlement updates only previously unsettled predictions. Redis ranking caches are invalidated and clients refresh their standings.

This design keeps user interaction responsive while using database state to enforce deadlines and scoring. No money is staked or paid out.

## 7. AI, chat and security boundaries

### Match analyst

The analyst grounds questions in the stored match snapshot. Common queries can be answered locally using cricket facts; optional Gemini calls provide natural-language interpretation. Commentary and over summaries have deterministic fallbacks and usage controls for external calls. Questions and answers are associated with a user, fixture cycle and source sequence. AI output can be imperfect and cannot change the authoritative score, result or prediction points.

Questions and match context may be sent to Gemini, so users should avoid personal information. The API key remains a backend secret. The AI component is not an autonomous agent with arbitrary database-writing or system-execution tools.

### Chat and moderation

The chat service validates content, enforces five messages per ten seconds and checks account eligibility. High-confidence abuse and Gemini BLOCK verdicts are rejected with HTTP 422 before insertion. A valid AI approval is required for automatic publication. Ambiguous, suspicious, unclassified or provider-unavailable messages remain pending for human moderation and are not public. Moderators can approve, reject or remove messages; visible changes are sent through live notifications. Chat history is scoped to the current fixture cycle.

### Authentication and authorization

- Clerk issues the user session; the gateway verifies credentials and applies local account status and role checks.
- Signed Clerk webhooks synchronize identity changes; a local user record controls eligibility.
- Public match reads and the public score WebSocket do not grant permission to write predictions, chat or AI questions.
- Protected operations derive the acting user from server-side authentication, not an arbitrary client-provided identity.
- Administrative fixture, account and moderation operations require the admin role.
- Service-to-service operations use internal routes and a shared secret where implemented. The gateway limits WebSocket upgrades to the configured browser origin and does not forward arbitrary destinations.
- Keep database credentials, Clerk backend secrets, internal service keys and Gemini keys out of source control. Public frontend configuration is not a credential store.

## 8. Public API surface

Representative existing routes are listed below for interview and integration reference. All REST paths use the `/api` gateway prefix; the WebSocket route is outside that prefix.

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/health` | Gateway liveness |
| GET | `/api/auth/me` | Current authenticated account |
| GET | `/api/matches` | Match list |
| GET | `/api/matches/:id` | Current match snapshot |
| GET | `/api/matches/:id/scorecard` | Scorecard |
| GET | `/api/matches/:id/balls` | Delivery history |
| GET | `/api/matches/:id/questions` | Current prediction window |
| POST | `/api/predictions` | Submit a pick |
| GET | `/api/matches/:id/leaderboard` | Match standings |
| GET | `/api/leaderboard/global` | Global standings |
| GET | `/api/predictions/me/stats` | Fan statistics |
| GET / POST | `/api/matches/:id/chat` | Chat history / send message |
| GET | `/api/matches/:id/ai/feed` | Commentary and summaries |
| GET / POST | `/api/matches/:id/ai/questions` | Personal analyst history / ask |
| GET / POST | `/api/simulations` | Admin list / create fixture |
| GET | `/api/simulations/:id/status` | Admin simulation status |
| PATCH | `/api/simulations/:id/config` | Admin timing configuration |
| POST | `/api/simulations/:id/:action` | Admin lifecycle command |
| GET | `/api/simulations/ops/health` | Admin TCP connectivity checks |
| WS | `/ws?matchId=<id>&since=<seq>` | Live match subscription and replay |

This document does not introduce or rename endpoints. Refer to gateway controllers and the original assignment specification for the complete required contract.

## 9. Hosted deployment

```mermaid
flowchart TD
    Client["Browser"]
    Front["Vercel / Next.js"]
    Clerk["Clerk"]
    Client --> Front
    Client --> Clerk
    subgraph Host["Render — one backend instance"]
        Gateway["Public API gateway"]
        Apps["Eight NestJS apps in one Node process"]
        Bus["In-process event dispatch"]
        Gateway --> Apps
        Apps --> Bus
        Bus --> Apps
    end
    Client -->|HTTPS and WSS| Gateway
    Apps --> Neon[("Neon PostgreSQL")]
    Apps --> KV[("Redis-compatible Key Value")]
    Apps --> AI["Gemini, optional"]
```

The public demo uses the compact Docker build in `services/render/`. Its preparation script replaces the Kafka transport in the image with in-process delivery, and the runner boots the eight Nest applications inside one Node process. The SQL outbox and domain service boundaries remain, and Redis-compatible storage continues to supply cache and live notifications.

**An external Kafka broker is not part of this hosted profile.** Kafka group offsets, broker replay and Kafka-specific dead-letter handling are not provided by the local event dispatch implementation. Do not horizontally scale this compact profile as-is: independent processes would not share the same in-memory handlers. The free hosting environment can sleep, interrupting active simulations and live connections; recovery depends on service restart and durable state. A production deployment requires additional work.

Public application: https://kricbuzz-live-frontend.vercel.app/

Backend health endpoint: https://kricbuzz-live-server.onrender.com/api/health

See [Render deployment notes](services/render/README.md) for build configuration and isolated smoke-test instructions.

## 10. Observability and verification

- Prometheus and Grafana in the local environment expose API probes/latency, WebSocket handshake metrics, Kafka consumer lag, Redis activity and optional PostgreSQL monitoring.
- The admin dashboard presents fixture controls, activity, engagement and service connectivity. A reachable TCP listener does not prove application or dependency health.
- Automated tests cover cricket rules, prediction deadlines and settlement, chat moderation, AI responses, Kafka retry/dead-letter behavior and failure paths.
- Integration checks cover matches, simulations, WebSocket replay, windows, predictions, chat and AI.
- The compact-backend smoke test starts disposable infrastructure and checks health, access rejection, fixture creation and successive ball frames under resource limits.

Historical development test results are recorded in the [README](README.md). These are bounded checks, not a production capacity certification or evidence of a high-availability deployment.

## 11. Engineering trade-offs and next steps

| Decision | Benefit | Limitation / next step |
| --- | --- | --- |
| Shared PostgreSQL with logical service ownership | Simplifies relational constraints, transactions and development | Shared database couples migrations and resource usage; isolate data ownership when scaling requires it. |
| Transactional outbox | Keeps domain writes and intended events consistent | Relay retries can repeat events; add comprehensive consumer idempotency, monitoring and safe parallel claims before scaling relays. |
| Kafka locally | Durable event stream and independent consumer groups | Single local broker is not highly available; production would require replicated brokers or managed streaming. |
| Redis Pub/Sub for live notifications | Lightweight, low-latency browser fan-out | Transient messages can be lost; preserve replay and snapshot reconciliation. |
| WebSocket rooms plus REST | Low-latency updates with recovery via durable history | Many concurrent connections increase memory and connection pressure; benchmark fan-out and backpressure. |
| Centralized gateway and Clerk | Simplifies public access checks | Gateway is a shared failure boundary; production needs load balancing and defence-in-depth on internal services. |
| Local AI fallback | Retains basic analysis when external AI fails | Language quality and accuracy vary; add evaluation and structured grounding. |
| Compact one-process hosted backend | Reduces memory and cost for a demo | No broker semantics or independent scaling; restore external messaging and independently deployed workers for production. |
| Simulation-based analytics | Transparent and reproducible product logic | Estimates depend on simulated delivery probabilities, not real-world player ability. |

### Prioritized future work

1. Establish repeatable load tests for API latency, concurrent WebSocket clients, event lag and database contention.
2. Design safe distributed scheduling, outbox claims and idempotency before horizontally scaling backend services.
3. Deploy durable messaging with broker redundancy and a continuously available backend where budget allows.
4. Expand automated recovery tests, secret scanning, observability alerts and backup/restore exercises.
5. Evaluate AI accuracy and simulation calibration with representative scenarios.

The current project demonstrates end-to-end application engineering, event-driven service boundaries and practical infrastructure trade-offs. The compact public deployment is designed to demonstrate the product within constrained resources, not to claim unmeasured production-scale throughput.
