import React, { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { io } from "socket.io-client";
import {
  Activity,
  LayoutDashboard,
  UploadCloud,
  ScrollText,
  Layers,
  ScanSearch,
  Siren,
  Bell,
  Files,
  Users,
  Settings,
  BookOpen,
  Sun,
  Moon,
  LogOut,
  Menu,
  RefreshCw,
} from "lucide-react";
import { api, run, fields, params, token, useData, notify } from "./api";
import {
  Dashboard,
  Filters,
  Groups,
  Detail,
  Exports,
  Ingest,
  Logs,
} from "./analytics";
import { Team, Credentials } from "./team";
import { Landing } from "./landing";
import "./style.css";
const nav = {
  overview: ["Overview", LayoutDashboard],
  upload: ["Upload logs", UploadCloud],
  explorer: ["Log explorer", ScrollText],
  groups: ["Error groups", Layers],
  analysis: ["Root cause analysis", ScanSearch],
  incidents: ["Incidents", Siren],
  alerts: ["Alerts", Bell],
  reports: ["Reports", Files],
  users: ["Team", Users],
  settings: ["Settings", Settings],
  docs: ["API docs", BookOpen],
};
function Logo() {
  return (
    <div className="logo">
      <Activity />
      LogSense
    </div>
  );
}
function Auth({ setUser, initialRegister = false }) {
  const [reg, toggle] = useState(initialRegister);
  useEffect(() => {
    toggle(initialRegister);
  }, [initialRegister]);
  return (
    <div className="login">
      <form
        className="card stack"
        onSubmit={(e) => {
          e.preventDefault();
          const body = fields(e);
          run(async () => {
            const r = await api(reg ? "register" : "login", body);
            sessionStorage.setItem("token", r.token);
            setUser(r.user);
            location.hash = "overview";
          });
        }}
      >
        <a href="#home" style={{ width: "fit-content" }}>
          <Logo />
        </a>
        <h1>{reg ? "Create a workspace" : "Welcome back"}</h1>
        <p>
          {reg
            ? "Start a private workspace as its administrator."
            : "Sign in to investigate your application logs."}
        </p>
        <Credentials register={reg} />
        <button className="primary">{reg ? "Register" : "Sign in"}</button>
        <button
          type="button"
          onClick={() => {
            toggle(!reg);
            location.hash = reg ? "login" : "register";
          }}
        >
          {reg ? "Return to sign in" : "Create a new workspace"}
        </button>
        <a
          href="#home"
          className="link"
          style={{ textAlign: "center", fontSize: 13 }}
        >
          ← Back to overview
        </a>
      </form>
    </div>
  );
}
function App() {
  const [user, setUser] = useState(null),
    [rev, bump] = useState(0),
    [hash, route] = useState(location.hash),
    [open, menu] = useState(false),
    [toast, say] = useState(""),
    [filters, set] = useState({}),
    [dark, theme] = useState(localStorage.theme !== "light"),
    [live, connect] = useState(false);
  const refresh = () => bump((x) => x + 1);
  const [tab, id] = hash.slice(1).split("/"),
    page = Object.hasOwn(nav, tab) || tab === "group" ? tab : "overview",
    write = user?.role !== "Viewer";
  const overview =
    tab !== "home" &&
    ["overview", "groups", "analysis", "reports"].includes(page);
  const services = useData(user ? "services" : "", rev);
  const data = useData(user && overview ? "stats?" + params(filters) : "", rev);
  useEffect(() => {
    let timer;
    const alert = (e) => {
      say(e.detail);
      clearTimeout(timer);
      timer = setTimeout(() => say(""), 4600);
    };
    window.addEventListener("toast", alert);
    const onHash = () => {
      const next = location.hash;
      const key = next.slice(1).split("/")[0];
      route(next);
      menu(false);
      set({});
      const section = key && !Object.hasOwn(nav, key) && !["login", "register", "group", "home"].includes(key)
        ? document.getElementById(key)
        : null;
      if (section) section.scrollIntoView({ behavior: "smooth" });
      else window.scrollTo(0, 0);
    };
    window.addEventListener("hashchange", onHash);
    if (token()) run(async () => setUser(await api("me")));
    return () => {
      window.removeEventListener("toast", alert);
      window.removeEventListener("hashchange", onHash);
    };
  }, []);
  useEffect(() => {
    if (!user) return;
    const s = io({ auth: { token: token() } });
    s.on("connect", () => connect(true));
    s.on("disconnect", () => connect(false));
    s.on("alert", (n) => {
      notify(n.message);
      refresh();
    });
    return () => s.disconnect();
  }, [user]);
  useEffect(() => {
    document.documentElement.dataset.theme = localStorage.theme = dark
      ? "dark"
      : "light";
  }, [dark]);
  return (
    <>
      {toast && (
        <div className="toast" role="status">
          {toast}
        </div>
      )}
      {!user ? (
        tab === "login" || tab === "register" ? (
          <Auth setUser={setUser} initialRegister={tab === "register"} />
        ) : (
          <Landing
            user={null}
            dark={dark}
            toggleTheme={() => theme(!dark)}
          />
        )
      ) : tab === "home" ? (
        <Landing user={user} dark={dark} toggleTheme={() => theme(!dark)} />
      ) : (
        <>
          <aside className={open ? "show" : ""}>
            <a
              href="#home"
              style={{ padding: 0, background: "transparent" }}
              title="Back to product overview"
            >
              <Logo />
            </a>
            <small>WORKSPACE</small>
            {Object.entries(nav).map(([k, [title, Icon]]) =>
              k === "upload" && !write ? null : (
                <React.Fragment key={k}>
                  {k === "users" && <small>MANAGE</small>}
                  <a
                    onClick={() => menu(false)}
                    className={k === page ? "active" : ""}
                    href={k === "docs" ? "/docs/" : "#" + k}
                    target={k === "docs" ? "_blank" : undefined}
                  >
                    <Icon />
                    {title}
                  </a>
                </React.Fragment>
              ),
            )}
            <footer>
              <div className="grow min-w-0">
                <b className="truncate block">{user.name}</b>
                <small>{user.role}</small>
              </div>
              <button
                title="Sign out"
                onClick={() => {
                  sessionStorage.clear();
                  location.href = "/";
                }}
              >
                <LogOut />
              </button>
            </footer>
          </aside>
          <main>
            <header>
              <button className="mobile" onClick={() => menu(!open)}>
                <Menu />
              </button>
              <h1 className="grow">{nav[page]?.[0] || "Error details"}</h1>
              <small className="status">
                <i style={{ background: live ? "#1bc196" : "#ef6677" }} />
                {live ? "Live alerts" : "Connecting"}
              </small>
              <button title="Refresh" onClick={refresh}>
                <RefreshCw />
              </button>
              <button title="Theme" onClick={() => theme(!dark)}>
                {dark ? <Sun /> : <Moon />}
              </button>
              {write && page !== "upload" && (
                <a className="primary" href="#upload">
                  <UploadCloud />
                  <span>Upload logs</span>
                </a>
              )}
            </header>
            <div className="content stack">
              {(overview || page === "explorer") && (
                <Filters
                  {...{ filters, set, services }}
                  search={page === "explorer"}
                />
              )}
              {overview &&
                (!data ? (
                  <div className="loading" />
                ) : page === "overview" ? (
                  <Dashboard {...{ data, set }} />
                ) : page === "reports" ? (
                  <>
                    <section className="card stack">
                      <h2>Export analysis</h2>
                      <p>
                        {data.total} events · {data.errors} errors. PDF includes
                        trends by service, severity and recommended checks. CSV
                        and JSON include filtered events.
                      </p>
                      <Exports filters={filters} pdf />
                    </section>
                    <Groups rows={data.groups.slice(0, 10)} analysis />
                  </>
                ) : (
                  <Groups rows={data.groups} analysis={page === "analysis"} />
                ))}
              {page === "explorer" && (
                <>
                  {id && (
                    <a className="link" href="#explorer">
                      Viewing one import · Show all events
                    </a>
                  )}
                  <Logs
                    key={params(filters) + id}
                    filters={{ ...filters, batch: id }}
                    rev={rev}
                  />
                </>
              )}
              {page === "upload" &&
                (write ? (
                  <Ingest refresh={refresh} />
                ) : (
                  <p>Read-only account</p>
                ))}
              {page === "group" && (
                <Detail key={id} {...{ id, write, rev, refresh }} />
              )}
              {["incidents", "settings", "users", "alerts"].includes(page) && (
                <Team key={page} {...{ page, user, rev, refresh, setUser }} />
              )}
            </div>
          </main>
        </>
      )}
    </>
  );
}
createRoot(document.getElementById("root")).render(<App />);
