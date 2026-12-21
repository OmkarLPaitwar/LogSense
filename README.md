# LogSense

**LogSense** is a full-stack **MERN** (MongoDB, Express.js, React.js, Node.js) application that turns raw application logs into searchable events, groups repeated errors into clear issues, suggests what to check, and lets teams track incidents through resolution. It runs locally with no cloud account or external AI API key required.

> Built for the **Frigga Cloud Software Developer Intern** technical assessment.

---

## Problem Statement

Modern applications generate thousands of repetitive log lines across multiple services and formats (plain text, JSON, CSV, Nginx access logs, Java/Node stack traces). During an outage, developers waste time reading near-duplicate errors that only differ by IP address, timestamp, or request ID, and often lack a simple shared workflow to track what broke and how it was resolved.

**LogSense solves this by:**
1. Parsing multi-format log files or REST API payloads while masking common secrets before storage.
2. Normalizing variable fields (IPs, UUIDs, request IDs, timestamps) and grouping matching errors using deterministic SHA-256 fingerprints.
3. Categorizing failures with ordered rules, highlighting error spikes, and sending live Socket.IO alerts.
4. Providing a collaborative workspace with role-based access, incident ownership/history, and PDF/CSV/JSON exports.

---

## Features and Functionality

- **Simple Overview Landing Page** — Clear before-and-after example, 3-step workflow, feature highlights, MERN stack summary, quick-start commands, and light/dark theme toggle.
- **Interactive Analytics Dashboard** — KPI summary cards, UTC event volume vs. error area chart, clickable severity donut chart, errors by service and category bar charts, and a 7×24 hourly UTC error heatmap.
- **Multi-Format Log Ingestion** — Drag-and-drop file upload (`.log`, `.txt`, `.csv`, `.json` up to 5 MiB / 20,000 entries), raw text/JSON paste, and `POST /api/ingest`. Protects against duplicate uploads with SHA-256 batch deduplication (`HTTP 409`).
- **Automatic Secret Redaction** — Masks common sensitive patterns (`Bearer`/`Basic` tokens, `password`, `secret`, `api_key`, `cookie`, and credentials inside URIs) with `[hidden]` before persistence.
- **Error Grouping & Root-Cause Hints** — Collapses repeated failures across services, tracks first/last occurrence and priority (`DEBUG 5` → `FATAL 100`), detects burst spike minutes, and displays matched signal text, specificity confidence, and suggested checks.
- **Searchable Log Explorer** — Regex-safe search across messages and stack traces with match highlighting, filters by service/level/category/UTC date range, pagination (25 rows/page), sort toggle, expandable stack traces, and copy button.
- **Incidents & Live Alerts** — Tracks incidents across `Open`, `Investigating`, `Resolved`, and `Closed` with assignees, timestamped notes, and activity history. Sends real-time Socket.IO alerts scoped to each workspace; `FATAL` events alert immediately while cooldowns prevent spam.
- **Reports & Exports** — Generates PDF analysis reports via PDFKit (severity bars, top services, top 10 groups with suggested checks) and streams filtered CSV/JSON exports directly from MongoDB cursors (CSV formula-injection safe).
- **Authentication, RBAC & Audit Trail** — JWT authentication (8-hour expiry), bcrypt password hashing (cost 12), isolated multi-tenant workspaces (`ws` UUID), `Admin` / `Developer` / `Viewer` permissions, and administrative audit logging.
- **Interactive API Docs** — Built-in Swagger UI served at `/docs/`.

---

## Core User Workflows

1. **Onboard**: Create a new isolated workspace via `#register`, or sign in via `#login` using a seeded demo account.
2. **Ingest**: Upload a sample file (e.g. `samples/cluster.log`) from **Upload logs**, paste raw lines, or send JSON to `POST /api/ingest`.
3. **Investigate**: Review the **Overview** dashboard, filter logs in **Log explorer**, expand stack traces, and open an **Error group** to view occurrences, related groups, and suggested checks.
4. **Respond**: Open (or inspect an auto-opened) **Incident**, assign an owner, update status from `Open` → `Investigating` → `Resolved`, and record notes. Monitor live notifications in **Alerts**.
5. **Report & Manage**: Export PDF/CSV/JSON evidence from **Reports** or **Log explorer**. Admins manage team roles (**Team**), alert thresholds, and the **Audit trail** (**Settings**).

---

## Technologies Used

| Layer | Technologies |
|---|---|
| **Frontend** | React 19, Vite 7, Tailwind CSS 3, Recharts 3, Lucide React, Socket.IO Client |
| **Backend** | Node.js (22.12+ / 24 LTS), Express 5, Socket.IO 4, Multer 2, PDFKit, `csv-parse`, Swagger UI Express |
| **Database** | MongoDB Community 7, Mongoose 8 |
| **Security** | `jsonwebtoken` (JWT), `bcryptjs`, `helmet`, `cors`, `express-rate-limit` |
| **Testing & Tooling** | Jest 30, Supertest 7, Vitest 3, `concurrently`, Docker Compose, GitHub Actions CI |

---

## Application Architecture

```mermaid
flowchart TD
  A[React + Tailwind Frontend] --> B[Express 5 REST API]
  B --> C[JWT Auth & RBAC Middleware]
  C --> D[Parser & Secret Redactor]
  D --> E[Classifier & SHA-256 Fingerprinter]
  E --> F[(MongoDB 7)]
  E --> G[Alert & Incident Rules]
  G --> F
  G --> H[Socket.IO Workspace Room]
  H --> A
  C --> I[Aggregation Queries & Exports]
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

### Project Structure

```text
LogSense/
├── server/
│   ├── index.js              # Express app, routes, middleware, Socket.IO, Swagger UI
│   ├── auth.js               # User creation, bcrypt hashing, JWT session & verification
│   ├── models.js             # Mongoose schemas & workspace-scoped indexes
│   ├── seed.js               # Optional demo data & role account seeder
│   ├── openapi.json          # OpenAPI specification for /docs/
│   ├── engines/
│   │   └── analyze.js        # Parsing, redaction, classification & fingerprinting
│   ├── services/
│   │   ├── ingest.js         # Deduplication, batch inserts, alerts & auto-incidents
│   │   ├── query.js          # Safe filtering & MongoDB aggregation pipelines
│   │   └── export.js         # PDFKit report generation & CSV/JSON streaming
│   └── tests/
│       ├── engine.test.js    # Unit tests for parsing, grouping & redaction
│       └── api.test.js       # Integration tests for auth, ingest, WS isolation & alerts
├── web/
│   ├── index.html
│   ├── vite.config.mjs
│   └── src/
│       ├── main.jsx          # Hash routing, layout shell, Socket.IO client & theme
│       ├── landing.jsx       # Simple public landing page
│       ├── landing.css       # Scoped landing page styles
│       ├── analytics.jsx     # Dashboard charts, uploads, explorer & group details
│       ├── team.jsx          # Incidents, alerts, users, settings & audit trail
│       ├── api.js            # Fetch wrapper, hooks & upload helper
│       ├── api.test.js       # Vitest unit tests for client helpers
│       └── style.css         # Shared light/dark theme tokens & workspace styles
├── samples/                  # cluster.log, gateway.csv, billing.json, worker.txt
├── docs/screenshots/         # App screenshots for this README
├── compose.yaml              # Optional Docker Compose stack
├── setup.js                  # Generates .env with random JWT_SECRET & DEMO_PASSWORD
└── package.json
```

---

## Setup and Installation

### Prerequisites
- **Node.js 22.12+** (22 or 24 LTS) and **npm**
- **MongoDB Community 7** running locally (on Windows, start the `MongoDB` service in Services)

### Installation & Local Run

```powershell
git clone <your-public-github-repo-url>
cd LogSense
npm ci
npm run setup
npm run seed
npm run build
npm start
```

Open **http://localhost:4000**.

- `npm run setup` creates `.env` with a random `JWT_SECRET` and `DEMO_PASSWORD` (without overwriting an existing `.env`).
- To view your generated `DEMO_PASSWORD` locally in a private terminal:
  ```powershell
  Get-Content .env | Select-String '^DEMO_PASSWORD='
  ```
- **Never commit `.env` or share credentials publicly.**

### Seeded Demo Accounts

| Email | Role | Capabilities |
|---|---|---|
| `admin@logsense.test` | Admin | All features, plus Team management, alert rules, and audit trail |
| `developer@logsense.test` | Developer | Upload logs, investigate groups, manage incidents, and export reports |
| `viewer@logsense.test` | Viewer | Browse dashboards/logs, export reports, and edit own display name |

### Development Mode

Use `npm run dev` to run the backend (`node --watch server` on port `4000`) and Vite frontend (`http://localhost:5173`, proxying `/api`, `/docs`, and `/socket.io`) together:

```powershell
npm run dev
```

### Docker Compose Alternative

If you have Docker Desktop with Compose v2 (no host MongoDB required):

```powershell
node setup.js
docker compose up -d --build
docker compose exec api npm run seed
docker compose logs api
```

Open **http://localhost:8080**. Stop with `docker compose down`.

---

## Quick 5-Minute Walkthrough

1. Open `http://localhost:4000` to view the landing page, then click **Sign in** and log in as `admin@logsense.test`.
2. Explore the seeded **Overview** dashboard (1,494 synthetic events over 14 days). Try filtering by service and hovering over charts or the heatmap.
3. Go to **Upload logs** and upload `samples/cluster.log`. Expect `10 accepted`, `9 errors`, `1 critical`, `5 groups`, and spike minute `2026-12-20T10:00Z`.
4. Open the PostgreSQL error group to see 5 different IP addresses collapsed into one signature with suggested troubleshooting steps.
5. Open **Incidents**, update the auto-opened incident to `Investigating` with a note, then `Resolved`. Check **Alerts** and **Audit trail** under **Settings**.
6. Re-upload `samples/cluster.log` to verify duplicate rejection (`HTTP 409`). Export a PDF from **Reports**.

---

## Screenshots

| Landing Page (Dark) | Landing Page (Light) |
|---|---|
| ![LogSense landing page dark mode](docs/screenshots/landing-dark.png) | ![LogSense landing page light mode](docs/screenshots/landing-light.png) |

| Overview Dashboard | Error Group Details |
|---|---|
| ![LogSense overview dashboard](docs/screenshots/overview.png) | ![LogSense error group details](docs/screenshots/group-detail.png) |

> **Demo link:** *(Add a short screen-recording or deployed demo link here before submitting.)*

---

## API Overview

Interactive Swagger UI is available at **`/docs/`** (sign in via `POST /api/login`, then authorize with the returned JWT).

| Endpoint | Purpose |
|---|---|
| `GET /api/health`, `POST /api/register`, `POST /api/login` | Public health check and authentication (JWT expires in 8h) |
| `GET /api/me`, `PATCH /api/profile` | Current user info and display name update |
| `GET/POST /api/users`, `PATCH /api/users/:id` | Workspace members and Admin role updates |
| `POST /api/ingest` | Upload `.log`/`.txt`/`.csv`/`.json` or JSON `{ text \| entries }` |
| `GET /api/logs`, `/stats`, `/services`, `/groups/:key` | Paginated events, dashboard aggregates, and group evidence |
| `GET /api/export/{pdf\|csv\|json}` | Filtered PDF summary or streaming CSV/JSON download |
| `GET/POST /api/incidents`, `PATCH /api/incidents/:id` | Create/find incidents and update status, owner, and notes |
| `GET /api/alerts`, `GET/PATCH /api/settings`, `GET /api/audit` | Notification history, alert rules, and last 50 audit entries |

---

## Testing and Debugging

Run the full automated test suite with local MongoDB running:

```powershell
npm test
```

- **Jest + Supertest (`server/tests/engine.test.js`, `server/tests/api.test.js`)** — 12 tests covering Nginx/Java stack parsing, SHA-256 fingerprinting, redaction, auth boundaries, file validation, duplicate rejection (`409`), workspace isolation, alert cooldowns, incidents, exports, and live Socket.IO notifications.
- **Vitest (`web/src/api.test.js`)** — Client query-string escaping and UTC date formatting helpers.
- **Temporary database isolation** — Integration tests create and drop a randomly named `logsense_test_*` database.

### Bugs Found & Fixed During Testing

1. **CSS collision on landing page `<aside>`** — Global sidebar rules (`aside { position: fixed }`) overlapped the hero preview card at desktop widths. Replaced the landing preview element with `<div role="region">` and scoped `.lp-*` styles so the landing page never collides with workspace styles.
2. **Blank Severity distribution donut chart** — On `#overview`, the Recharts 3 `<Pie>` legend rendered without the donut ring on initial paint. Fixed by specifying explicit `cx="50%"`, `cy="50%"`, per-item `fill` values, and `isAnimationActive={false}`.
3. **Simplified landing page UX** — Removed dense technical tables and jargon from the landing page after review so first-time visitors immediately understand what LogSense does in seconds.

### Known Limitations

- Single-instance assessment design; imports are capped at 5 MiB / 20,000 entries and inserted in batches of 500 without multi-document MongoDB transactions.
- Dashboard caps: 90 recent time buckets, top 100 signatures, 10 groups in PDF reports, 200 recent incidents/alerts, and 50 audit entries.
- Alert thresholds evaluate arrival time (not event timestamp), so uploading historical bursts can trigger alerts and auto-open incidents.
- Redaction is best-effort regex matching — never submit real production secrets.
- Auth uses `sessionStorage` JWTs (8h) with no password reset, MFA, email verification, or SMTP notifications.

---

## AI Development Experience (Code0 VS Code Extension)

> **Important disclosure:** See [CODE0.md](CODE0.md). **Do not submit placeholder text below.** Complete 3–5 real sessions using the [Code0 VS Code Extension](https://marketplace.visualstudio.com/items?itemName=frigga.code0) inside VS Code, verify every change independently, and replace each entry with your real observations before submitting to Frigga Cloud.

| # | Date | Task / Area | How Code0 Helped | What I Independently Verified | Files Affected | Outcome |
|---|---|---|---|---|---|---|
| 1 | _YYYY-MM-DD_ | _e.g. Inspect `server/engines/analyze.js` parsing & redaction_ | _Describe prompt & suggestion_ | _Describe test/check you ran_ | _`server/engines/analyze.js`_ | _Accepted / Modified / Rejected_ |
| 2 | _YYYY-MM-DD_ | _e.g. Review or extend an Express API endpoint & validation_ | _Describe prompt & suggestion_ | _Describe API test / Swagger check_ | _`server/index.js`_ | _Accepted / Modified / Rejected_ |
| 3 | _YYYY-MM-DD_ | _e.g. Refine a React component or UI state handling_ | _Describe prompt & suggestion_ | _Describe browser check & build_ | _`web/src/...`_ | _Accepted / Modified / Rejected_ |
| 4 | _YYYY-MM-DD_ | _e.g. Add or debug a MongoDB query / index / test case_ | _Describe prompt & suggestion_ | _Describe `npm test` output_ | _`server/...`_ | _Accepted / Modified / Rejected_ |
| 5 | _YYYY-MM-DD_ | _e.g. Refactoring or bug fix during manual testing_ | _Describe prompt & suggestion_ | _Describe verification result_ | _Files changed_ | _Accepted / Modified / Rejected_ |

---

## License

Created for the Frigga Cloud Labs Software Developer Intern evaluation.
