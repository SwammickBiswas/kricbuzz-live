# Kricbuzz web

Next.js App Router, React, Lucide, TanStack Query, Clerk, locally bundled fonts and flags. Use Node 22.23+ and one package manager. The web folder sits alongside services. Leave the existing NestJS gateway, simulator and workers running. Stop the old dashboard on port 3000.

## Run in PowerShell from web

    pnpm install
    Copy-Item .env.example .env.local
    notepad .env.local
    pnpm dev

Set NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY to the existing Clerk development publishable key (pk_test_...). Never copy backend secrets into this app. No Clerk secret is needed by this client. The NestJS gateway must validate bearer tokens and enforce roles. Allow http://localhost:3000 on your gateway and in Clerk. Leave NEXT_PUBLIC_PREVIEW=false for real data. Open http://localhost:3000. Guests can see public data without a key.

To inspect the design without services, set NEXT_PUBLIC_PREVIEW=true and restart. Sample data and the countdown are illustrative and static. Chat and prediction interactions reset on navigation. Admin and account features need live mode. Preview does not call the backend. Public environment variables are bundled at build time. Restart after changes and rebuild before deployment.

## Integration checklist
- Open /matches/demo and /matches/eng-nz. Check the scores against the API. The selected room consumes /ws?matchId=...&since=... and refreshes REST data on events. Background scores refresh every eight seconds. Reconnect fetches the latest snapshot. Recent commentary is bounded.
- Use /matches/demo/scorecard, /matches/demo/analyst and /matches/demo/standings. Chat and AI questions require a signed-in account. The analyst may forward questions to Gemini.
- Submit a pick during an open window. Check settlement under /predictions and /leaderboard. The server controls deadlines. /profile shows performance. Use the account avatar for Clerk settings.
- /admin is for admins. Create a fixture with a unique identifier and team codes, start or pause it, edit timings, or approve pending messages. Existing matches need no migration.
- pnpm check and pnpm build verify TypeScript and production compilation. Use HTTPS and WSS URLs in production.

Flags from flag-icons, MIT license included. Original generated stadium background. No backend credentials or database changes included.
