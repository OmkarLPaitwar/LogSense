import React, { useState } from "react";
import {
  Activity,
  ArrowDown,
  ArrowRight,
  BarChart3,
  BellRing,
  Check,
  Copy,
  FileDown,
  Layers,
  Moon,
  Search,
  ShieldCheck,
  Sun,
  UploadCloud,
  Users,
} from "lucide-react";
import "./landing.css";

const STEPS = [
  {
    icon: UploadCloud,
    title: "1. Upload your logs",
    text: "Drop a .log, .txt, .csv, or .json file, or paste raw lines straight into the app.",
  },
  {
    icon: Layers,
    title: "2. Group repeated errors",
    text: "LogSense removes changing IDs and IPs, groups matching failures, and suggests what to check.",
  },
  {
    icon: BellRing,
    title: "3. Track and resolve",
    text: "Get live alerts on spikes, assign incidents to teammates, leave notes, and export a report.",
  },
];

const FEATURES = [
  {
    icon: BarChart3,
    title: "Clear dashboard",
    text: "See error trends over time, severity breakdowns, busiest services, and an hourly error heatmap.",
  },
  {
    icon: Layers,
    title: "Automatic grouping",
    text: "Collapse thousands of noisy repeat errors into a handful of easy-to-read issue groups.",
  },
  {
    icon: Search,
    title: "Fast log explorer",
    text: "Search messages and stack traces, highlight matches, and filter by service, level, or date.",
  },
  {
    icon: BellRing,
    title: "Incidents & live alerts",
    text: "Move issues from Open to Resolved with owner history and real-time notifications.",
  },
  {
    icon: ShieldCheck,
    title: "Secret redaction",
    text: "Masks common passwords, API keys, and tokens before logs are saved to the database.",
  },
  {
    icon: FileDown,
    title: "PDF, CSV & JSON exports",
    text: "Share clean PDF summaries with stakeholders or download filtered events for deeper analysis.",
  },
];

const STACK = [
  { name: "MongoDB", role: "Stores logs, groups, incidents & users" },
  { name: "Express.js", role: "REST API, auth, validation & exports" },
  { name: "React.js", role: "Interactive dashboard & log explorer" },
  { name: "Node.js", role: "Log parsing, redaction & live alerts" },
];

const RUN_CMD = `npm ci
npm run setup
npm run seed
npm run build && npm start`;

export function Landing({ user, dark, toggleTheme }) {
  const [copied, setCopied] = useState(false);

  async function copyCommands() {
    try {
      await navigator.clipboard.writeText(RUN_CMD);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      setCopied(false);
    }
  }

  return (
    <div className="lp" id="top">
      <nav className="lp-nav" aria-label="Primary">
        <div className="lp-wrap lp-nav-inner">
          <a href="#top" className="lp-brand">
            <span className="lp-brand-mark">
              <Activity />
            </span>
            LogSense
          </a>
          <div className="lp-nav-links">
            <a href="#how-it-works">How it works</a>
            <a href="#features">Features</a>
            <a href="#tech-stack">Tech stack</a>
          </div>
          <div className="lp-nav-actions">
            <button
              type="button"
              className="lp-btn lp-btn-icon"
              title="Toggle theme"
              aria-label="Toggle theme"
              onClick={toggleTheme}
            >
              {dark ? <Sun /> : <Moon />}
            </button>
            {user ? (
              <a className="lp-btn lp-btn-sm lp-btn-primary" href="#overview">
                Open workspace
                <ArrowRight />
              </a>
            ) : (
              <>
                <a className="lp-btn lp-btn-sm hide-sm" href="#login">
                  Sign in
                </a>
                <a className="lp-btn lp-btn-sm lp-btn-primary" href="#register">
                  Get started
                </a>
              </>
            )}
          </div>
        </div>
      </nav>

      {/* Hero */}
      <section className="lp-hero">
        <div className="lp-wrap lp-hero-grid">
          <div>
            <span className="lp-kicker">Log analysis &amp; incident tracking</span>
            <h1>Find what broke in your logs, fast.</h1>
            <p className="lp-lead">
              Upload application logs from any service. LogSense groups repeated
              errors, suggests what to check, and helps your team resolve
              incidents in one place.
            </p>
            <div className="lp-hero-cta">
              {user ? (
                <a className="lp-btn lp-btn-primary" href="#overview">
                  Open workspace
                  <ArrowRight />
                </a>
              ) : (
                <>
                  <a className="lp-btn lp-btn-primary" href="#register">
                    Get started
                    <ArrowRight />
                  </a>
                  <a className="lp-btn" href="#login">
                    Sign in
                  </a>
                </>
              )}
            </div>
            <p className="lp-hero-note">
              Self-hosted MERN app. Runs locally with no cloud account or AI key.
            </p>
          </div>

          <div
            className="lp-demo-card"
            role="region"
            aria-label="Example showing how LogSense groups repeated log errors"
          >
            <div className="lp-demo-label">
              <span>Before · Raw log lines</span>
              <span>5 lines</span>
            </div>
            <div className="lp-raw-lines mono">
              <span>ERROR [postgres] connection refused 10.1.0.4:5432</span>
              <span>ERROR [postgres] connection refused 10.1.0.7:5432</span>
              <span>ERROR [postgres] connection refused 10.1.0.8:5432</span>
              <span>ERROR [postgres] connection refused 10.1.0.9:5432</span>
              <span>ERROR [postgres] connection refused 10.1.0.10:5432</span>
            </div>

            <div className="lp-demo-divider">
              <ArrowDown size={14} />
              Grouped automatically by LogSense
            </div>

            <div className="lp-result-box">
              <div className="lp-result-top">
                <strong>Database connection failure</strong>
                <span className="lp-count-badge">5 occurrences</span>
              </div>
              <p>
                Suggested check: verify database health, connection pool limits,
                and network access from the affected service.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* How it works */}
      <section className="lp-section lp-section-alt" id="how-it-works">
        <div className="lp-wrap">
          <div className="lp-sec-head">
            <h2>How it works</h2>
            <p>
              Go from a messy log dump to a tracked incident in three simple
              steps.
            </p>
          </div>
          <div className="lp-steps">
            {STEPS.map(({ icon: Icon, title, text }) => (
              <div className="lp-step" key={title}>
                <span className="lp-step-icon">
                  <Icon />
                </span>
                <h3>{title}</h3>
                <p>{text}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Features */}
      <section className="lp-section" id="features">
        <div className="lp-wrap">
          <div className="lp-sec-head">
            <h2>Everything your team needs</h2>
            <p>
              Built to keep log debugging organized for developers, admins, and
              read-only viewers.
            </p>
          </div>
          <div className="lp-features">
            {FEATURES.map(({ icon: Icon, title, text }) => (
              <div className="lp-feature" key={title}>
                <Icon />
                <h3>{title}</h3>
                <p>{text}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Tech stack */}
      <section className="lp-section lp-section-alt" id="tech-stack">
        <div className="lp-wrap">
          <div className="lp-sec-head">
            <h2>Built with the MERN stack</h2>
            <p>
              Includes JWT authentication, role-based access (Admin, Developer,
              Viewer), real-time Socket.IO alerts, PDFKit reports, and Swagger
              API docs.
            </p>
          </div>
          <div className="lp-stack-grid">
            {STACK.map((item) => (
              <div className="lp-stack-item" key={item.name}>
                <strong>{item.name}</strong>
                <span>{item.role}</span>
              </div>
            ))}
          </div>

          <div className="lp-run-box">
            <pre className="mono">{RUN_CMD}</pre>
            <div className="lp-run-note">
              <button
                type="button"
                className="lp-btn lp-btn-sm"
                onClick={copyCommands}
              >
                {copied ? <Check /> : <Copy />}
                {copied ? "Copied" : "Copy commands"}
              </button>
              <span>
                Seeds 1,494 sample events and three demo accounts for quick
                testing on <code>http://localhost:4000</code>.
              </span>
              <a
                className="lp-link"
                href="/docs/"
                target="_blank"
                rel="noreferrer"
              >
                Explore REST API docs
                <ArrowRight size={14} />
              </a>
            </div>
          </div>
        </div>
      </section>

      {/* Simple bottom CTA */}
      <section className="lp-cta">
        <div className="lp-wrap">
          <h2>Ready to explore LogSense?</h2>
          <p>
            Create a private workspace or sign in to inspect sample logs right
            away.
          </p>
          <div className="lp-cta-actions">
            {user ? (
              <a className="lp-btn lp-btn-primary" href="#overview">
                Open workspace
                <ArrowRight />
              </a>
            ) : (
              <>
                <a className="lp-btn lp-btn-primary" href="#register">
                  Create workspace
                  <ArrowRight />
                </a>
                <a className="lp-btn" href="#login">
                  <Users size={15} />
                  Sign in
                </a>
              </>
            )}
          </div>
        </div>
      </section>

      <footer className="lp-footer">
        <div className="lp-wrap lp-footer-inner">
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <span className="lp-brand-mark" style={{ width: 26, height: 26 }}>
              <Activity size={14} />
            </span>
            <strong style={{ fontSize: 14 }}>LogSense</strong>
          </div>
          <div className="lp-footer-links">
            <a href="#login">Sign in</a>
            <a href="#register">Create workspace</a>
            <a href="/docs/" target="_blank" rel="noreferrer">
              API docs
            </a>
            <a href="#top">Back to top</a>
          </div>
        </div>
      </footer>
    </div>
  );
}
