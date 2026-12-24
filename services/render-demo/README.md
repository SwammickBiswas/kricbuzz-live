# Kricbuzz backend demo

Extract into the repository root. Run `node services/render-demo/test.cjs` with Docker Desktop running Linux containers. This builds from your local services directory. Use the same code revision as the ZIP. The test launches a fresh isolated Compose project with disposable PostgreSQL and Redis, no published ports, and dummy keys. It checks HTTP health, anonymous access rejection, unsigned webhook rejection, fixture creation and two consecutive ball frames over /ws. The probe shares the 512 MiB and 0.1 CPU limits. Cleanup removes only this test project's containers, volumes and local build image. A pass does not measure load capacity or validate real Clerk credentials.

## After the test passes

1. Commit services/render-demo alongside the existing services code in your connected Git repository. Keep secrets out of Git. Leave your existing development Docker files unchanged.
2. Prepare a separate empty Neon demo database. From services with DIRECT_URL and DATABASE_URL set for that demo database only, run `pnpm exec prisma migrate deploy --config prisma7.config.ts`. Do not point this demo at your active local database. Its scheduler and outbox workers write data automatically.
3. Create a dedicated Free Render Key Value instance in the web service region. Treat its contents as disposable. Stop if a free option is unavailable. Check all providers' usage allowances.
4. In Render create a Free Web Service from the repository. Use Docker, root directory `services`, Dockerfile `./render-demo/Dockerfile`, context `.`, health path `/api/health`. Leave the Docker command empty. Keep one instance.
5. Before deploying, set DATABASE_URL (Neon pooled connection), REDIS_URL (internal Key Value URL), CLIENT_URL (exact browser origin, initially http://localhost:3000), CLERK_SECRET_KEY, CLERK_PUBLISHABLE_KEY, CLERK_WEBHOOK_SIGNING_SECRET and a random MATCH_INTERNAL_KEY (32 random bytes encoded as hex). Set AI_ENABLED=false. Render supplies PORT. Never use smoke.yml credentials online.
6. Register the Clerk webhook at /api/webhooks/clerk using the matching signing secret. Verify /api/health returns {"status":"ok"} and /api/auth/me rejects anonymous access. Check logs and memory, then validate real sign-in and a live match. Change CLIENT_URL to the exact Vercel origin before frontend testing.

## Tradeoffs

This Docker build transforms only its own copy. Eight Nest apps share one Node process. Only the gateway listens publicly. SQL outbox events dispatch to local handlers without Kafka offsets, replay or dead-letter handling. A failing handler may delay delivery or cause duplicate processing. Do not scale horizontally. Free service sleep interrupts simulation and background work. This is a demo configuration. Keeping Kafka and continuous simulations requires a different deployment.
