# LogSense

LogSense converts application logs into searchable events, groups repeated failures and suggests investigation steps. Teams can assign incidents, update their status and export evidence. The core runs locally without an AI key or cloud account.

## Quick start on Windows, macOS or Linux

Use Node.js 22.12+ (22 or 24 LTS), npm and a running MongoDB Community 7 server. On Windows, start MongoDB from Services if it isn't running. Extract the archive, then open a terminal in the LogSense directory containing package.json.

```powershell
npm ci
npm run setup
npm run seed
npm run build
npm start
```

Open http://localhost:4000. Setup creates a local .env file, preserving any existing one. Use the generated DEMO_PASSWORD value from that file for all three local demo accounts. To display it in PowerShell in a **private terminal** run:

```powershell
Get-Content .env | Select-String '^DEMO_PASSWORD='
```

| Sign-in email | Role | Capabilities |
|---|---|---|
| admin@logsense.test | Admin | All features, including team, rules and audit |
| developer@logsense.test | Developer | Import, investigate, export and manage incidents |
| viewer@logsense.test | Viewer | Browse, export and edit own display name |

Seeding is optional and skips an existing demo admin. Registration starts a separate empty workspace. To work together, have the admin create accounts in **Team**. Do not publish .env or reuse demo credentials. Public registration should be restricted before internet deployment.

For development use `npm run dev` instead of build and start. Open http://localhost:5173. Vite proxies HTTP and WebSocket traffic to port 4000. If overriding PORT for development, also set it in the shell before starting Vite. The production build serves the frontend from Express. Stop the server with Ctrl+C.

## Docker Compose alternative

Install Docker Desktop with Compose v2. Generate .env with `node setup.js` or manually copy .env.example and fill JWT_SECRET with a random value of at least 32 characters and DEMO_PASSWORD with a unique password. No host MongoDB installation is needed.

```powershell
docker compose up -d --build
docker compose exec api npm run seed
docker compose logs api
```

Visit http://localhost:8080. The database is stored in the named data volume. Stop with `docker compose down`. Compose sets the internal database URL automatically. For remote hosting put TLS in front of nginx, set ORIGIN to the frontend origin, configure an authenticated private MongoDB instance, manage keys in a secret store, configure trusted proxy rate limiting and backups, and omit demo seeding. Compose is intended for a local evaluation.

## Five-minute walkthrough

1. Sign in as admin. The seed creates 1,494 synthetic events over two weeks. Hover over charts, try a service filter and inspect the heatmap. The live indicator refers to alerts. Refresh for other users' changes.
2. Upload samples/cluster.log once. Expect 10 accepted events, 9 errors including 1 fatal, 5 distinct groups and a spike. The timestamps in sample files are fixed. Reset date filters if necessary.
3. Select **Inspect imported events**, expand a PostgreSQL row and open its group. Five different IP addresses share the same signature. Review the matched text, suggested checks and supporting occurrences. Group details cover the entire workspace history.
4. Open the incident. The default rule creates one after five matching events arrive within five minutes. Assign it to the developer, choose Investigating, add a note, then resolve it. Open Alerts to see notification history.
5. Export a PDF from Reports or download CSV/JSON from the explorer. Upload the same file again to verify duplicate protection. Try the other sample formats.

## API

Open /docs/ for Swagger UI. Sign in with POST /api/login, then use Authorize with the token alone. The JWT expires after eight hours. Example for PowerShell, after creating an account:

```powershell
$base = 'http://localhost:4000/api'
$credential = Get-Credential
$body = @{ email = $credential.UserName; password = $credential.GetNetworkCredential().Password } | ConvertTo-Json
$session = Invoke-RestMethod -Method Post -Uri "$base/login" -ContentType 'application/json' -Body $body
$headers = @{ Authorization = "Bearer $($session.token)" }
$payload = @{ entries = @(@{ service='orders'; level='ERROR'; message='GET /orders 503'; timestamp=[DateTime]::UtcNow.ToString('o') }) } | ConvertTo-Json -Depth 5
Invoke-RestMethod -Method Post -Uri "$base/ingest" -Headers $headers -ContentType 'application/json' -Body $payload
Invoke-RestMethod -Uri "$base/stats?service=orders" -Headers $headers
```

| Endpoints under /api | Purpose |
|---|---|
| GET health, POST register, POST login | Public connection and session endpoints |
| GET me, PATCH profile | Current identity and display name |
| GET users, POST users, PATCH users/{id} | Workspace members and role management |
| POST ingest | Multipart file and optional service, or JSON with text or entries |
| GET logs, stats, services, groups/{key} | Events, aggregates, service list and group evidence |
| GET export/{type} | pdf, csv or json |
| GET/POST incidents, PATCH incidents/{id} | Open by fingerprint and update status, owner and note |
| GET alerts, GET/PATCH settings, GET audit | Notifications, rules and recent administrative activity |

Logs, stats and exports accept q, level, category, service, key, batch, from and to. Dates are inclusive YYYY-MM-DD in UTC. Logs support page (1-based, 25 rows) and order (asc or desc). Socket.IO uses auth.token and emits alert to the authenticated workspace.

## How analysis works

- Input must be UTF-8, at most 5 MiB and 20,000 entries. Use lowercase CSV headers or JSON objects with timestamp, level, service, message and optional stack. JSON accepts an object or array. Text accepts one event per line, JSON lines, ISO timestamps with optional [service], common Java/Node stack frames and Nginx access lines. Missing times use import time. Supply explicit UTC offsets. Invalid timestamps or missing structured messages are skipped. Invalid JSON documents and structurally broken CSV are rejected.
- Explicit severity takes precedence. Priority ranges from DEBUG 5 to FATAL 100. ERROR and FATAL count as errors. Detection uses ordered patterns from server/engines/analyze.js. Confidence describes pattern specificity, not statistical probability. Verify recommendations with the original system.
- A normalized message replaces common request IDs, timestamps, IP addresses, UUIDs and variable numbers. HTTP-like status numbers are retained. Matching patterns share a SHA-256 fingerprint across services inside one workspace. Counts, first and last event times, affected services and peak priority are persisted. The dashboard labels one occurrence in the selected range as new and multiple as recurring. This measures frequency, not release regressions.
- Import deduplication compares content, format and fallback service. An identical API payload also returns 409. Include actual timestamps to distinguish repeated observations. Spike detection flags a minute containing at least five errors and more than three times the average of other error-bearing minutes in that import. This heuristic also flags isolated bursts.
- Alert thresholds use import time, so historical uploads can trigger alerts. FATAL bypasses the frequency threshold for notifications. Cooldown applies per fingerprint. Incidents are created at the frequency threshold when automation is enabled. Resolution duration uses wall time since incident creation.
- Messages and stacks are truncated to 4,096 and 8,192 characters. Redaction covers common sensitive patterns before storage. It is best effort. Only use sanitized, authorized logs. Never submit real credentials.

## Architecture

```mermaid
flowchart TD
  A[React and Tailwind] --> B[Express API]
  B --> C[JWT and role checks]
  C --> D[Parse and redact]
  D --> E[Classify and fingerprint]
  E --> F[(MongoDB)]
  E --> G[Alert and incident rules]
  G --> F
  G --> H[Socket.IO workspace]
  H --> A
  C --> I[Queries and reports]
  I --> F
```

```mermaid
erDiagram
  WORKSPACE ||--o{ USER : includes
  WORKSPACE ||--|| SETTINGS : configures
  WORKSPACE ||--o{ AUDIT : records
  WORKSPACE ||--o{ BATCH : imports
  BATCH ||--|| RESULT : summarizes
  BATCH ||--o{ LOG : contains
  SERVICE ||--o{ LOG : emits
  GROUP o|--o{ LOG : matches
  GROUP ||--o{ INCIDENT : tracks
  GROUP ||--o{ ALERT : triggers
  ALERT ||--|| NOTIFICATION : produces
```

Workspace is a logical UUID field (ws) on all collections. Relations use workspace-scoped identifiers and fingerprints. Mongoose schemas and indexes live in server/models.js. Express routes and Socket.IO start in server/index.js. The analysis, ingestion, queries and exports are separate modules. React entry and navigation live in web/src/main.jsx. The API client, analytics and team views are separate modules.

## Tests and limitations

Run `npm test` with local MongoDB running. For a separate test server set TEST_MONGO_URI. Tests create and remove a randomly named logsense_test_ database and require permission for those operations. Jest and Supertest exercise the engine, authenticated API, database, files, workspace isolation, incidents, reports and live notifications. Vitest covers client query and time helpers. The GitHub workflow also builds the UI and container images.

- This is a single-instance assessment application. Imports are memory-bounded by request limits and inserted in batches of 500. Multi-collection updates are not transactional. Concurrent imports may race on alert and incident creation. Large-scale production use needs queues, transactional retries, retention controls and centralized rate limiting.
- Dashboard shows up to 90 recent time buckets, top 100 signatures and top services. Detailed reports summarize ten groups. History views show 200 recent incidents/alerts and 50 audit entries. Dates, severity and category rules can affect counts. Duplicate grouping is deterministic and can merge or split borderline cases.
- No external LLM, third-party cloud monitoring, email or paid services. Sample data is synthetic. Session tokens are kept in sessionStorage. No password reset, MFA or email verification. For production add stronger session management, secret scanning and application-specific parsers.
- Local verification used Node 24, MongoDB 7 and headless Chromium. Docker and hosted GitHub Actions were not run in the development environment. See CODE0.md for assessment tooling disclosure.
