# G1: dual WebSocket hubs

The gateway selects a local WebSocket upstream in round-robin order from
`REALTIME_SERVICE_PORTS`. When unset, the existing single
`REALTIME_SERVICE_PORT` (or port 4004) remains the default. Clients continue
using the same public /ws endpoint. No raw ports are added to the UI.

Each hub subscribes independently to the same Redis match channels. Ordered
replay still uses the match service and the last received sequence. Each hub
renews a presence lease every two seconds; Redis atomically sums non-expired
leases and removes expired ones. This counts connected sockets, not unique users.
An abruptly stopped hub's presence expires after eight seconds.

## Isolated local integration test (Windows PowerShell)

From services, after installing the project dependencies:

```powershell
docker run --rm -d --name kricbuzz-scale-redis -p 127.0.0.1:6381:6379 redis:7-alpine
$env:SCALE_TEST_REDIS_URL = "redis://127.0.0.1:6381"
pnpm run check:ws-scale
docker stop kricbuzz-scale-redis
Remove-Item Env:SCALE_TEST_REDIS_URL
```

The test boots two independent Node/Nest processes and a real gateway proxy,
using a local in-memory match-history fixture and isolated Redis. It asserts
5+5 round-robin distribution, three sampled live balls delivered to all ten
clients in under one second from Redis publish, recovery of an ordered missing
ball followed by a live ball, and accurate aggregate presence and expired
lease cleanup. No Neon, Kafka, Clerk, or Gemini credentials are required.
This measures Redis-to-client latency, not end-to-end simulator-to-client
latency or production capacity.

## Optional full stack

If the normal local Docker Compose stack is already configured and you want
two hub containers in the full stack, run from services:

```powershell
docker compose -f docker-compose.yml -f docker-compose.override.yml -f docker-compose.realtime-scale.yml up -d --build
docker compose -f docker-compose.yml -f docker-compose.override.yml -f docker-compose.realtime-scale.yml ps
```

The overlay adds a second hub in the shared local network namespace and
configures two upstreams. Leave the overlay out of the hosted demo. Both local
upstreams should be healthy; round-robin is not a health-aware failover
mechanism. A failed upstream may cause failed connection attempts; clients
reconnect using their saved sequence cursor. Do not scale the existing
single-process hosted demo horizontally without changing its event bus.
