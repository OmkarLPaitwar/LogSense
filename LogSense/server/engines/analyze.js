const { createHash } = require("node:crypto");
const { parse } = require("csv-parse/sync");
const hash = (s) => createHash("sha256").update(s).digest("hex");
const clean = (s) =>
  String(s ?? "")
    .replace(/\b(Bearer|Basic)\s+[^\s"',;]+/gi, "$1 [hidden]")
    .replace(
      /((?:password|passwd|secret|api[-_]?key|(?:access[-_]?|refresh[-_]?)?token|authorization|cookie)["']?\s*[:=]\s*)("[^"]*"|'[^']*'|[^\s&,;]+)/gi,
      "$1[hidden]",
    )
    .replace(/(:\/\/[^\s:/]+:)[^@\s]+@/g, "$1[hidden]@");
const rules = [
  [
    "Memory",
    /OutOfMemory|heap limit|OOMKilled|out of memory|heap space/i,
    "Memory limit reached",
    "Compare heap usage with container limits. Profile allocations and check recent traffic before raising limits.",
  ],
  [
    "Database",
    /postgres|sqlstate|jdbc|database|mongoerror|connection pool|psql|:5432/i,
    "Database connectivity or query failure",
    "Check the SQL state, pool saturation and database health. Verify access from the affected service.",
  ],
  [
    "Authentication",
    /unauthori[sz]ed|invalid token|authentication fail|forbidden|\b40[13]\b/i,
    "Credential or access policy failure",
    "Check token expiry, issuer, clock skew and required permissions.",
  ],
  [
    "Network",
    /ETIMEDOUT|timeout|timed out|ECONNRESET|ECONNREFUSED|ENOTFOUND/i,
    "Upstream connectivity issue",
    "Compare upstream latency with client timeouts. Check DNS, routes and dependency health.",
  ],
  [
    "HTTP",
    /\b[45]\d\d\b|bad gateway|api fail/i,
    "Unsuccessful API request",
    "Inspect response status and correlate gateway logs with the originating endpoint.",
  ],
  [
    "Application",
    /exception|typeerror|referenceerror|panic|traceback/i,
    "Unhandled application error",
    "Inspect the first application stack frame. Reproduce with sanitized inputs and compare the last release.",
  ],
  [
    "Other",
    /$/,
    "Cause undetermined",
    "Compare adjacent events, deployment times and affected dependencies.",
  ],
];
function fingerprint(message) {
  const pattern = message
    .toLowerCase()
    .replace(
      /\d{4}-\d\d-\d\d[t ]\S+|\b[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}\b|\b(?:\d{1,3}\.){3}\d{1,3}\b/g,
      "?",
    )
    .replace(/((?:request|trace|span)[-_ ]?id[=: ]+)\S+/g, "$1?")
    .replace(/\b\d+\b/g, (n) => (/^[45]\d\d$/.test(n) ? n : "?"))
    .replace(/\s+/g, " ")
    .trim();
  return { pattern, key: hash(pattern) };
}
function analyze(row, fallback, now) {
  let message = clean(row.message ?? row.msg ?? row.log)
    .trim()
    .slice(0, 4096);
  if (!message) return;
  const stack = clean(row.stack ?? row.stackTrace ?? row.trace).slice(0, 8192);
  const service =
    clean(row.service || row.app || fallback || "general")
      .trim()
      .slice(0, 80) || "general";
  const ts = row.timestamp ?? row.time ?? row.date;
  const at = ts == null ? now : new Date(ts);
  if (isNaN(at)) return;
  const evidence = message + " " + stack;
  const [category, re, cause, steps] = rules.find((r) => r[1].test(evidence));
  let level = String(row.level || row.severity || "").toUpperCase();
  if (!/^(INFO|WARN|ERROR|FATAL|DEBUG)$/.test(level))
    level = /critical|fatal|panic|oomkilled|outofmemory/i.test(
      level + " " + message,
    )
      ? "FATAL"
      : /error|failed|exception|timeout|\b[45]\d\d\b/i.test(message) ||
          category === "Network"
        ? "ERROR"
        : /warn/i.test(level + message)
          ? "WARN"
          : "INFO";
  const priority = { FATAL: 100, ERROR: 75, WARN: 45, INFO: 15, DEBUG: 5 }[
    level
  ];
  return {
    message,
    stack,
    service,
    at,
    level,
    priority,
    category: priority >= 75 ? category : "Normal",
    ...(priority >= 75
      ? {
          ...fingerprint(message),
          cause,
          steps,
          signal: evidence.match(re)[0] || "No specific match",
          confidence:
            category === "Other"
              ? "Low"
              : category === "Application" || category === "HTTP"
                ? "Moderate"
                : "High",
        }
      : {}),
  };
}
function lineRow(line) {
  if (line.startsWith("{")) {
    try {
      return JSON.parse(line);
    } catch {
      return null;
    }
  }
  const nginx = line.match(
    /^\S+ .*?\[(\d+)\/(\w+)\/(\d+):([\d:]+) ([+-]\d+)\] "(.+?)" (\d{3})/,
  );
  if (nginx) {
    const [, d, m, y, t, z, req, status] = nginx;
    return {
      service: "nginx",
      timestamp: [d, m, y, t, z].join(" "),
      message: req + " " + status,
      level: +status >= 400 ? "ERROR" : "INFO",
    };
  }
  let timestamp = line.match(
    /^\d{4}[-/]\d\d[-/]\d\d[T ]\d\d:\d\d:\d\d(?:[.,]\d+)?(?:Z|[+-]\d\d:?\d\d)?/,
  )?.[0];
  let rest = line.slice(timestamp?.length || 0).trim();
  const level = rest.match(
    /^\[?(INFO|WARN(?:ING)?|DEBUG|ERROR|FATAL|CRITICAL)\b\]?:?/i,
  )?.[1];
  if (level) rest = rest.replace(/^\[?\w+\]?:?\s*/, "");
  const service = rest.match(/^\[([^\]]+)\]/)?.[1];
  return {
    timestamp: timestamp?.replaceAll("/", "-").replace(",", "."),
    level,
    service,
    message: service ? rest.slice(service.length + 2) : rest,
  };
}
function read(raw, format, fallback) {
  const now = new Date();
  let rows = [],
    skipped = 0;
  if (!raw.trim() || raw.includes("\0") || raw.includes("\uFFFD"))
    throw Error("Expected nonempty UTF-8 input");
  if (format === "json") {
    const data = JSON.parse(raw);
    rows = Array.isArray(data) ? data : [data];
  } else if (format === "csv")
    rows = parse(raw, {
      columns: true,
      bom: true,
      skip_empty_lines: true,
      trim: true,
    });
  else
    for (const line of raw.split(/\r?\n/)) {
      if (!line.trim()) continue;
      if (rows.at(-1) && /^\s+at |^Caused by:|^\s+\.\.\./.test(line)) {
        let r = rows.at(-1);
        r.stack = ((r.stack || "") + "\n" + line).slice(0, 8192);
      } else rows.push(lineRow(line.trim()));
    }
  if (rows.length > 20000) throw Error("Limit 20,000 entries");
  const logs = [];
  for (const row of rows) {
    const entry =
      row && typeof row === "object" && !Array.isArray(row)
        ? analyze(row, fallback, now)
        : null;
    if (entry) logs.push(entry);
    else skipped++;
  }
  if (!logs.length)
    throw Error("No valid entries. Check message and timestamp fields.");
  return { logs, skipped };
}
module.exports = { read, clean, hash, analyze, fingerprint };
