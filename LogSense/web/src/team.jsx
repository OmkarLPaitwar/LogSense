import React from "react";
import { api, fields, run, useData, date, notify } from "./api";
import { Empty } from "./analytics";
export function Credentials({ register }) {
  return (
    <>
      {register && (
        <input required name="name" placeholder="Full name" maxLength={120} />
      )}
      <input required type="email" name="email" placeholder="Email address" />
      <input
        type="password"
        name="password"
        required
        minLength={8}
        placeholder="Password (8+ characters)"
      />
    </>
  );
}
export function Team({ page, user, rev, refresh, setUser }) {
  const admin = user.role === "Admin",
    write = user.role !== "Viewer";
  const items = useData(page, rev),
    members = useData(page === "incidents" ? "users" : "", rev),
    audit = useData(page === "settings" && admin ? "audit" : "", rev);
  const save = (path, body, method = "PATCH") =>
    run(async () => {
      const r = await api(path, body, method);
      if (path === "profile") setUser(r);
      refresh();
      notify("Saved");
    });
  if (!items) return <div className="loading" />;
  if (page === "alerts")
    return (
      <section className="card">
        <h2>Notification history</h2>
        {!items.length && <Empty>No alerts yet.</Empty>}
        {items.map((n) => (
          <a className="groupRow" key={n._id} href={"#group/" + n.key}>
            <small>{date(n.createdAt)} UTC</small>
            {n.message}
          </a>
        ))}
      </section>
    );
  if (page === "incidents")
    return (
      <>
        {!items.length && <Empty>Open an incident from an error group.</Empty>}
        {items.map((n) => (
          <section className="card stack" key={n._id + "-" + n.updatedAt}>
            <div className="row">
              <span className="badge">{n.status}</span>
              <small>
                {date(n.createdAt)} UTC · {n.owner || "Unassigned"}{" "}
                {n.resolved &&
                  " · Resolved in " +
                    Math.round(
                      (new Date(n.resolved) - new Date(n.createdAt)) / 60000,
                    ) +
                    " min"}
              </small>
            </div>
            <a className="link" href={"#group/" + n.key}>
              {n.title}
            </a>
            {write && members && (
              <form
                className="row"
                onSubmit={(e) => {
                  e.preventDefault();
                  const body = fields(e);
                  if (
                    body.status !== "Closed" ||
                    confirm("Close this incident?")
                  )
                    save("incidents/" + n._id, body);
                }}
              >
                <select name="status" defaultValue={n.status}>
                  {["Open", "Investigating", "Resolved", "Closed"].map((s) => (
                    <option key={s}>{s}</option>
                  ))}
                </select>
                <select name="owner" defaultValue={n.owner}>
                  <option value="">Unassigned</option>
                  {members.map((m) => (
                    <option key={m.id} value={m.email}>
                      {m.name}
                    </option>
                  ))}
                </select>
                <input
                  className="grow"
                  name="note"
                  placeholder="Add investigation note"
                />
                <button>Save update</button>
              </form>
            )}
            <details>
              <summary>Activity ({n.history.length})</summary>
              {n.history.map((s, i) => (
                <p key={i}>{s}</p>
              ))}
            </details>
          </section>
        ))}
      </>
    );
  if (page === "users")
    return (
      <>
        <section className="card">
          <h2>Workspace members</h2>
          {items.map((m) => (
            <div key={m.id} className="groupRow">
              <b>{m.name}</b>
              <small className="grow">{m.email}</small>
              {admin && m.id !== user.id ? (
                <select
                  value={m.role}
                  onChange={(e) =>
                    confirm("Change permissions for " + m.email + "?") &&
                    save("users/" + m.id, { role: e.target.value })
                  }
                >
                  <option>Admin</option>
                  <option>Developer</option>
                  <option>Viewer</option>
                </select>
              ) : (
                m.role
              )}
            </div>
          ))}
        </section>
        {admin && (
          <form
            className="card stack"
            onSubmit={(e) => {
              e.preventDefault();
              save("users", fields(e), "POST");
              e.target.reset();
            }}
          >
            <h2>Add a member</h2>
            <Credentials register />
            <select name="role">
              <option>Viewer</option>
              <option>Developer</option>
              <option>Admin</option>
            </select>
            <button className="primary">Create account</button>
          </form>
        )}
      </>
    );
  return (
    <>
      <form
        className="card stack"
        onSubmit={(e) => {
          e.preventDefault();
          save("profile", fields(e));
        }}
      >
        <h2>Profile · {user.email}</h2>
        <input name="name" required defaultValue={user.name} />
        <button>Save profile</button>
      </form>
      <form
        className="card stack"
        onSubmit={(e) => {
          e.preventDefault();
          const v = fields(e);
          save("settings", {
            threshold: +v.threshold,
            cooldown: +v.cooldown,
            automatic: !!v.automatic,
          });
        }}
      >
        <h2>Alert rules</h2>
        <p>
          Fatal events trigger alerts immediately. Frequency rules count
          matching events received during the last five minutes.
        </p>
        <label>
          Event threshold{" "}
          <input
            disabled={!admin}
            type="number"
            min="1"
            max="1440"
            name="threshold"
            required
            defaultValue={items.threshold}
          />
        </label>
        <label>
          Cooldown in minutes{" "}
          <input
            disabled={!admin}
            type="number"
            min="1"
            max="1440"
            name="cooldown"
            required
            defaultValue={items.cooldown}
          />
        </label>
        <label>
          <input
            disabled={!admin}
            type="checkbox"
            name="automatic"
            defaultChecked={items.automatic}
          />{" "}
          Automatically open incidents at the threshold
        </label>
        {admin && <button className="primary">Save rules</button>}
      </form>
      {audit && (
        <section className="card">
          <h2>Audit trail</h2>
          {audit.map((a) => (
            <p key={a._id}>
              {date(a.createdAt)} · {a.email} · {a.event}
            </p>
          ))}
        </section>
      )}
    </>
  );
}
