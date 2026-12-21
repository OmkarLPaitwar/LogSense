import React, { useState } from "react";
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  CartesianGrid,
  XAxis,
  YAxis,
  Tooltip,
  BarChart,
  Bar,
  Cell,
  PieChart,
  Pie,
  Legend,
} from "recharts";
import { UploadCloud, Download, Copy, ChevronRight } from "lucide-react";
import { api, notify, run, params, upload, useData, date } from "./api";
export const Empty = ({ children }) => (
  <div className="empty">
    {children || "No matching events. Change filters or import a log."}
  </div>
);
export function Filters({ filters, set, services, search = false }) {
  function bind(k) {
    return {
      value: filters[k] || "",
      onChange: (e) => set({ ...filters, [k]: e.target.value }),
    };
  }
  return (
    <div className="row filters">
      {search && (
        <input placeholder="Search messages or stacks" {...bind("q")} />
      )}
      {Object.entries({
        service: services || [],
        level: ["DEBUG", "INFO", "WARN", "ERROR", "FATAL"],
        category: [
          "Database",
          "Application",
          "Network",
          "HTTP",
          "Memory",
          "Authentication",
          "Other",
          "Normal",
        ],
      }).map(([k, values]) => (
        <select aria-label={k} key={k} {...bind(k)}>
          <option value="">Any {k}</option>
          {values.map((v) => (
            <option key={v}>{v}</option>
          ))}
        </select>
      ))}
      <label>
        From <input type="date" {...bind("from")} />
      </label>
      <label>
        To <input type="date" {...bind("to")} />
      </label>
      <button onClick={() => set({})}>Reset</button>
    </div>
  );
}
export function Exports({ filters, pdf = false }) {
  return (
    <div className="row">
      {(pdf ? ["pdf", "csv", "json"] : ["csv", "json"]).map((type) => (
        <button
          key={type}
          onClick={() =>
            run(async () => {
              const a = document.createElement("a");
              a.href = URL.createObjectURL(
                await api("export/" + type + "?" + params(filters)),
              );
              a.download = "logsense." + type;
              a.click();
              setTimeout(() => URL.revokeObjectURL(a.href), 10000);
            })
          }
        >
          <Download />
          {type.toUpperCase()}
        </button>
      ))}
    </div>
  );
}
export function Groups({ rows, analysis = false }) {
  return (
    <div className="card">
      <h2>
        {analysis ? "Suggested causes" : "Error signatures"}{" "}
        <small>By frequency</small>
      </h2>
      {!rows.length && <Empty />}
      {rows.map((g) => (
        <a className="groupRow" href={"#group/" + g.key} key={g.key}>
          <span className={"badge " + (g.priority === 100 ? "FATAL" : "WARN")}>
            P{g.priority === 100 ? "1" : "2"}
          </span>
          <div className="grow min-w-0">
            <strong className="block truncate">{g.pattern}</strong>
            <small>
              {g.category} · {g.services.join(", ")} ·{" "}
              {g.value === 1 ? "New" : "Recurring"}
            </small>
            {analysis && (
              <p>
                {g.cause} · {g.confidence} confidence
                <br />
                {g.steps}
              </p>
            )}
          </div>
          <b>{g.value.toLocaleString()}</b>
          <ChevronRight />
        </a>
      ))}
    </div>
  );
}
const palette = [
  "#15b998",
  "#6995f9",
  "#e6a441",
  "#ef6677",
  "#9878ed",
  "#44b4d0",
  "#96a5b7",
];
const tip = {
  contentStyle: {
    background: "var(--card)",
    border: "1px solid var(--line)",
    borderRadius: 10,
  },
  itemStyle: { color: "var(--ink)" },
};
function Chart({ title, children }) {
  return (
    <section className="card min-w-0">
      <h2>{title}</h2>
      <ResponsiveContainer width="100%" height={225}>
        {children}
      </ResponsiveContainer>
    </section>
  );
}
export function Dashboard({ data: d, set }) {
  const t = d.totals[0] || { unique: 0, single: 0 };
  if (!d.total) return <Empty />;
  const max = Math.max(1, ...d.heat.map((x) => x.value));
  return (
    <>
      <div className="metrics">
        {Object.entries({
          "Total events": d.total,
          Errors: d.errors,
          Critical: d.levels.find((x) => x._id === "FATAL")?.value || 0,
          "Error rate": ((100 * d.errors) / d.total).toFixed(2) + "%",
          "Unique groups": t.unique,
          "New (single)": t.single,
          Recurring: t.unique - t.single,
          "Most affected": d.services[0]?._id || "—",
        }).map(([k, v], i) => (
          <section key={k}>
            <small>
              <i style={{ background: palette[i % 7] }} />
              {k}
            </small>
            <b className="truncate" title={String(v)}>
              {v.toLocaleString()}
            </b>
          </section>
        ))}
      </div>
      <div className="charts">
        <Chart title="Event volume & errors · UTC">
          <AreaChart data={d.timeline}>
            <CartesianGrid vertical={false} stroke="var(--line)" />
            <XAxis
              dataKey="_id"
              tickFormatter={(x) => x.slice(5)}
              minTickGap={24}
            />
            <YAxis width={38} />
            <Tooltip {...tip} />
            <Legend />
            <Area
              dataKey="volume"
              stroke={palette[0]}
              fill={palette[0]}
              fillOpacity={0.16}
              strokeWidth={2}
            />
            <Area
              dataKey="errors"
              stroke={palette[3]}
              fill={palette[3]}
              fillOpacity={0.13}
              strokeWidth={2}
            />
          </AreaChart>
        </Chart>
        <Chart title="Severity distribution">
          <PieChart>
            <Pie
              data={d.levels.map((v) => ({
                ...v,
                fill:
                  {
                    INFO: palette[0],
                    DEBUG: palette[1],
                    WARN: palette[2],
                    ERROR: palette[3],
                    FATAL: palette[4],
                  }[v._id] || palette[6],
              }))}
              dataKey="value"
              nameKey="_id"
              cx="50%"
              cy="50%"
              innerRadius={49}
              outerRadius={78}
              paddingAngle={3}
              stroke="none"
              isAnimationActive={false}
              onClick={(v) => set({ level: v.name })}
            >
              {d.levels.map((v) => (
                <Cell
                  cursor="pointer"
                  key={v._id}
                  fill={
                    {
                      INFO: palette[0],
                      DEBUG: palette[1],
                      WARN: palette[2],
                      ERROR: palette[3],
                      FATAL: palette[4],
                    }[v._id] || palette[6]
                  }
                />
              ))}
            </Pie>
            <Tooltip {...tip} />
            <Legend />
          </PieChart>
        </Chart>
      </div>
      <div className="both">
        {["services", "categories"].map((k, i) => (
          <Chart key={k} title={i ? "Errors by category" : "Errors by service"}>
            <BarChart data={d[k].slice(0, 7)} layout="vertical">
              <XAxis type="number" allowDecimals={false} />
              <YAxis type="category" dataKey="_id" width={104} />
              <Tooltip {...tip} cursor={{ fill: "var(--line)" }} />
              <Bar
                dataKey="value"
                name="Errors"
                fill={palette[i]}
                radius={[0, 4, 4, 0]}
                maxBarSize={18}
              />
            </BarChart>
          </Chart>
        ))}
      </div>
      <section className="card overflow-auto">
        <h2>
          Hourly error activity <small>UTC · Hover for count</small>
        </h2>
        <div className="heat">
          {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((day, i) => (
            <React.Fragment key={day}>
              <small>{day}</small>
              {Array.from({ length: 24 }, (_, hour) => {
                const n =
                  d.heat.find((x) => x._id.day === i + 1 && x._id.hour === hour)
                    ?.value || 0;
                return (
                  <div
                    key={hour}
                    title={day + " " + hour + ":00 · " + n + " errors"}
                    style={{
                      background: palette[0],
                      opacity: 0.09 + (0.91 * n) / max,
                    }}
                  />
                );
              })}
            </React.Fragment>
          ))}
          <span />
          {Array.from({ length: 24 }, (_, i) => (
            <small key={i}>{i}</small>
          ))}
        </div>
      </section>
      <Groups rows={d.groups.slice(0, 6)} />
    </>
  );
}
export function Ingest({ refresh }) {
  const [file, pick] = useState(),
    [progress, set] = useState(null),
    [result, done] = useState();
  function submit(e) {
    e.preventDefault();
    const { service, text } = e.target.elements;
    run(async () => {
      set(0);
      done(null);
      try {
        const r = file
          ? await upload(file, service.value, set)
          : await api("ingest", { text: text.value, service: service.value });
        done(r);
        refresh();
        notify("Analysis complete");
      } finally {
        set(null);
      }
    });
  }
  return (
    <>
      <form className="card stack" onSubmit={submit}>
        <label
          className="drop"
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            pick(e.dataTransfer.files[0]);
          }}
        >
          <UploadCloud size={34} />
          <strong>{file?.name || "Drop a file here or browse"}</strong>UTF-8 ·
          LOG, TXT, JSON or CSV · 5 MB maximum
          <input
            hidden
            type="file"
            accept=".log,.txt,.csv,.json"
            onChange={(e) => pick(e.target.files[0])}
          />
        </label>
        {file ? (
          <button type="button" onClick={() => pick(null)}>
            Remove file
          </button>
        ) : (
          <textarea
            required
            name="text"
            placeholder="Or paste plain text or JSON lines here"
            rows="6"
          />
        )}
        <input
          name="service"
          placeholder="Fallback service (optional)"
          maxLength={80}
        />
        <button disabled={progress !== null} className="primary">
          {progress === null
            ? "Analyze logs"
            : progress === 100
              ? "Analyzing…"
              : "Uploading " + progress + "%"}
        </button>
      </form>
      {result && (
        <section className="card">
          <h2>Import complete</h2>
          <p>
            {result.accepted} accepted · {result.skipped} skipped ·{" "}
            {result.errorCount} errors · {result.critical} critical ·{" "}
            {result.groups} groups
          </p>
          <p>Spike minutes · {result.spikes.join(", ") || "None detected"}</p>
          <a className="link" href={"#explorer/" + result.batch}>
            Inspect imported events →
          </a>
        </section>
      )}
    </>
  );
}
function Mark({ text, q }) {
  const i = q ? text.toLowerCase().indexOf(q.toLowerCase()) : -1;
  return i < 0 ? (
    text
  ) : (
    <>
      {text.slice(0, i)}
      <mark>{text.slice(i, i + q.length)}</mark>
      {text.slice(i + q.length)}
    </>
  );
}
export function Logs({ filters, rev }) {
  const [page, go] = useState(1),
    [order, sort] = useState("desc");
  const data = useData("logs?" + params({ ...filters, page, order }), rev);
  if (!data) return <div className="loading" />;
  return (
    <section className="card">
      <div className="row justify-between">
        <h2>{data.total} events · UTC</h2>
        <button onClick={() => sort(order === "asc" ? "desc" : "asc")}>
          {order === "desc" ? "Newest first" : "Oldest first"}
        </button>
        <Exports filters={filters} />
      </div>
      {!data.total && <Empty />}
      {data.rows.map((r) => (
        <details key={r._id}>
          <summary className="event">
            <small>{date(r.at)}</small>
            <span className={"badge " + r.level}>{r.level}</span>
            <b className="truncate">{r.service}</b>
            <code className="truncate">
              <Mark text={r.message} q={filters.q} />
            </code>
          </summary>
          <pre>
            <Mark text={r.message + "\n" + r.stack} q={filters.q} />
          </pre>
          <div className="row">
            {r.category} · Priority {r.priority}
            <button
              onClick={() =>
                run(async () => {
                  await navigator.clipboard.writeText(
                    r.message + "\n" + r.stack,
                  );
                  notify("Copied");
                })
              }
            >
              <Copy />
              Copy
            </button>
            {r.key && (
              <a className="link" href={"#group/" + r.key}>
                View group →
              </a>
            )}
          </div>
        </details>
      ))}
      <div className="row mt-4">
        <button disabled={page === 1} onClick={() => go(page - 1)}>
          Previous
        </button>
        {page} / {Math.max(1, Math.ceil(data.total / 25))}
        <button disabled={page * 25 >= data.total} onClick={() => go(page + 1)}>
          Next
        </button>
      </div>
    </section>
  );
}
export function Detail({ id, write, rev, refresh }) {
  const d = useData("groups/" + id, rev);
  if (!d) return <div className="loading" />;
  const g = d.group;
  return (
    <>
      <section className="card stack">
        <small>
          {g.category} · {g.count} occurrences · {g.services.join(", ")}
        </small>
        <h2>{g.pattern}</h2>
        <p>
          First {date(g.first)} · Last {date(g.last)} UTC
        </p>
        <h3>Possible cause · {g.cause}</h3>
        <p>
          {g.confidence} confidence · Matched “{g.signal}”
        </p>
        <p>{g.steps}</p>
        {write && (
          <button
            className="primary"
            onClick={() =>
              run(async () => {
                await api("incidents", { key: id });
                refresh();
                location.hash = "incidents";
              })
            }
          >
            Open or find incident
          </button>
        )}
      </section>
      {!!d.related.length && (
        <div className="card stack">
          <h2>Related groups</h2>
          {d.related.map((x) => (
            <a key={x.key} className="link" href={"#group/" + x.key}>
              {x.pattern}
            </a>
          ))}
        </div>
      )}
      <Logs filters={{ key: id }} rev={rev} />
    </>
  );
}
